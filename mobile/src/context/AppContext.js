// Global app state, cached on-device with AsyncStorage:
// - profile: the user's career profile (used by every AI feature)
// - tracker: saved jobs with an application status pipeline
// - matches: cached AI match scores per job
// - chats: saved Career Copilot conversations (the active one is shown)
// - feedback: jobs the user hid or marked "Not interested"
// Each tracker entry also keeps a notes timeline, a follow-up reminder and an interview date.
// When signed in, profile, tracker, feedback and chats are also synced to the server's SQLite
// database, so they follow the account to other devices. Guests stay local.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from './AuthContext';
import { sync } from '../api/client';
import { cancel, scheduleAt } from '../utils/notify';

export const STATUSES = [
  { key: 'saved', label: 'Saved', icon: 'bookmark' },
  { key: 'applied', label: 'Applied', icon: 'send' },
  { key: 'interview', label: 'Interview', icon: 'chatbubbles' },
  { key: 'offer', label: 'Offer', icon: 'trophy' },
  { key: 'rejected', label: 'Closed', icon: 'close-circle' },
];

const emptyProfile = {
  name: '',
  headline: '',
  experienceLevel: 'Junior',
  skills: [],
  preferredLocation: '',
  desiredSalary: '',
  salaryCurrency: 'USD',
  timeZone: '',
  needsVisaSponsorship: false,
  resume: '',
};

const KEYS = {
  profile: 'dw.profile',
  tracker: 'dw.tracker',
  matches: 'dw.matches',
  chats: 'dw.chats',
  activeChat: 'dw.activeChat',
  feedback: 'dw.feedback',
  settings: 'dw.settings',
};
const LOADED_KEYS = Object.keys(KEYS).length;
export const FOLLOW_UP_DAYS = 7;
const DAY = 86400000;

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
export const newChat = () => ({ id: newId(), title: 'New chat', messages: [], updatedAt: Date.now() });
const titleFor = (messages) => {
  const first = messages.find((m) => m.role === 'user')?.content || 'New chat';
  return first.length > 48 ? `${first.slice(0, 45).trim()}…` : first;
};

/** How complete the profile is (0-100), and what's missing. */
export function profileCompleteness(p) {
  const checks = [
    { key: 'name', label: 'Add your name', done: Boolean(p.name?.trim()) },
    { key: 'headline', label: 'Write a headline', done: Boolean(p.headline?.trim()) },
    { key: 'skills', label: 'Add at least 5 skills', done: (p.skills?.length || 0) >= 5 },
    { key: 'resume', label: 'Add your resume', done: (p.resume?.trim().length || 0) > 200 },
    { key: 'location', label: 'Set your location', done: Boolean(p.preferredLocation?.trim()) },
    { key: 'timeZone', label: 'Set your time zone', done: Boolean(p.timeZone?.trim()) },
    { key: 'salary', label: 'Set a salary goal', done: Boolean(p.desiredSalary?.trim()) },
  ];
  const done = checks.filter((c) => c.done).length;
  return { percent: Math.round((done / checks.length) * 100), missing: checks.filter((c) => !c.done) };
}

const AppContext = createContext(null);

function usePersisted(key, initial, ready) {
  const [value, setValue] = useState(initial);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(key)
      .then((raw) => raw && setValue(JSON.parse(raw)))
      .catch(() => {})
      .finally(() => {
        setLoaded(true);
        ready();
      });
  }, [key]);
  useEffect(() => {
    if (loaded) AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});
  }, [key, value, loaded]);
  return [value, setValue];
}

export function AppProvider({ children }) {
  const [loadedCount, setLoadedCount] = useState(0);
  const ready = useCallback(() => setLoadedCount((n) => n + 1), []);

  const [profile, setProfile] = usePersisted(KEYS.profile, emptyProfile, ready);
  const [tracker, setTracker] = usePersisted(KEYS.tracker, {}, ready);
  const [matches, setMatches] = usePersisted(KEYS.matches, {}, ready);
  const [chats, setChats] = usePersisted(KEYS.chats, [], ready);
  const [activeChatId, setActiveChatId] = usePersisted(KEYS.activeChat, null, ready);
  const [feedback, setFeedbackMap] = usePersisted(KEYS.feedback, {}, ready);
  // Device settings: follow-up reminder delay, weekly summary.
  const [settings, setSettings] = usePersisted(KEYS.settings, { followUpDays: FOLLOW_UP_DAYS, weeklySummary: true }, ready);

  const { user } = useAuth();
  // Latest values for callbacks and effects (updated after each render).
  const userRef = useRef(user);
  const trackerRef = useRef(tracker);
  const profileRef = useRef(profile);
  useEffect(() => {
    userRef.current = user;
    trackerRef.current = tracker;
    profileRef.current = profile;
  });
  const chatsRef = useRef(chats);
  useEffect(() => {
    chatsRef.current = chats;
  });
  const synced = useRef(false);
  const [syncing, setSyncing] = useState(false);
  const allLoaded = loadedCount >= LOADED_KEYS;

  // One-time move from the single saved chat of earlier versions.
  useEffect(() => {
    if (!allLoaded) return;
    AsyncStorage.getItem('dw.chat').then((raw) => {
      const old = raw && JSON.parse(raw);
      if (old?.length) {
        const chat = { ...newChat(), messages: old, title: titleFor(old) };
        setChats((c) => [chat, ...c]);
        setActiveChatId(chat.id);
      }
      AsyncStorage.removeItem('dw.chat').catch(() => {});
    }).catch(() => {});
  }, [allLoaded]);

  // Fire-and-forget server write when signed in. The local copy is the source of truth for the UI.
  const remote = useCallback((fn) => {
    if (userRef.current) fn().catch((err) => console.warn('[sync]', err.message));
  }, []);

  // On sign-in: merge this device's tracker into the account and pull the profile.
  // On sign-out: wipe the previous user's data from this device.
  const prevUserId = useRef(undefined);
  useEffect(() => {
    if (!allLoaded) return;
    const prev = prevUserId.current;
    const current = user?.id ?? null;
    prevUserId.current = current;
    if (current && prev !== current) {
      synced.current = false;
      setSyncing(true);
      Promise.all([
        sync.getProfile(),
        sync.mergeTracker(trackerRef.current),
        sync.getFeedback().catch(() => []),
        sync.listChats().catch(() => []),
      ])
        .then(async ([remoteProfile, mergedTracker, remoteFeedback, remoteChats]) => {
          setTracker(mergedTracker);
          setFeedbackMap((local) => {
            const merged = { ...local };
            for (const f of remoteFeedback) merged[f.jobId] = f;
            // Send guest-mode feedback up to the account.
            for (const [id, f] of Object.entries(local)) if (!remoteFeedback.some((r) => r.jobId === id)) sync.putFeedback(id, f.kind, f).catch(() => {});
            return merged;
          });
          // Chats: keep local ones, add any from the account that this device doesn't have (loaded on open).
          setChats((local) => {
            const have = new Set(local.map((c) => c.id));
            const remoteOnly = remoteChats.filter((c) => !have.has(c.id)).map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, messages: null }));
            local.filter((c) => c.messages?.length).forEach((c) => sync.putChat(c.id, c.title, c.messages).catch(() => {}));
            return [...local, ...remoteOnly].sort((a, b) => b.updatedAt - a.updatedAt);
          });
          const local = profileRef.current;
          if (remoteProfile && Object.keys(remoteProfile).length) {
            setProfile({ ...emptyProfile, ...remoteProfile });
          } else if (local.skills.length || local.resume || local.headline) {
            await sync.putProfile(local);
          } else if (!local.name) {
            setProfile((p) => ({ ...p, name: user.name }));
          }
          synced.current = true;
        })
        .catch((err) => console.warn('[sync]', err.message))
        .finally(() => setSyncing(false));
    } else if (!current && prev) {
      synced.current = false;
      setProfile(emptyProfile);
      setTracker({});
      setMatches({});
      setChats([]);
      setActiveChatId(null);
      setFeedbackMap({});
    }
  }, [user?.id, allLoaded]);

  // Push profile edits (debounced) once the first sync is done.
  useEffect(() => {
    if (!user || !synced.current) return;
    const id = setTimeout(() => remote(() => sync.putProfile(profile)), 800);
    return () => clearTimeout(id);
  }, [profile, user, remote]);

  const saveJob = useCallback(
    (job, note = '') => {
      if (trackerRef.current[job.id]) return;
      const entry = { job, status: 'saved', note, savedAt: Date.now(), updatedAt: Date.now() };
      setTracker((t) => ({ ...t, [job.id]: entry }));
      remote(() => sync.putEntry(job.id, entry));
    },
    [setTracker, remote],
  );

  const removeJob = useCallback(
    (id) => {
      setTracker((t) => {
        const next = { ...t };
        delete next[id];
        return next;
      });
      remote(() => sync.deleteEntry(id));
    },
    [setTracker, remote],
  );

  const toggleSave = useCallback(
    (job) => (tracker[job.id] ? removeJob(job.id) : saveJob(job)),
    [tracker, removeJob, saveJob],
  );

  const updateEntry = useCallback(
    (id, changes) => {
      const current = trackerRef.current[id];
      if (!current) return;
      const entry = { ...current, ...changes, updatedAt: Date.now() };
      setTracker((t) => ({ ...t, [id]: entry }));
      remote(() => sync.putEntry(id, entry));
    },
    [setTracker, remote],
  );

  const addTimeline = (entry, item) => [...(entry.timeline || []), { id: newId(), at: Date.now(), ...item }].slice(-100);

  /** Sets a follow-up reminder (or clears it with at = null) and schedules a notification for it. */
  const setFollowUp = useCallback(
    async (id, at, note) => {
      const entry = trackerRef.current[id];
      if (!entry) return;
      await cancel(entry.followUpNotificationId);
      const notificationId = at
        ? await scheduleAt(at, { title: `Follow up: ${entry.job.title}`, body: note || `Check in with ${entry.job.company} about your application.`, url: `/job/${encodeURIComponent(id)}` })
        : null;
      updateEntry(id, {
        followUpAt: at,
        followUpNote: note || entry.followUpNote,
        followUpNotificationId: notificationId,
        timeline: at ? addTimeline(entry, { type: 'reminder', text: `Follow-up reminder set for ${new Date(at).toDateString()}${note ? `: ${note}` : ''}` }) : entry.timeline,
      });
    },
    [updateEntry],
  );

  const setStatus = useCallback(
    (id, status) => {
      const entry = trackerRef.current[id];
      if (!entry || entry.status === status) return;
      const label = STATUSES.find((s) => s.key === status)?.label || status;
      const changes = { status, timeline: addTimeline(entry, { type: 'status', text: `Moved to ${label}` }) };
      if (status === 'applied' && !entry.appliedAt) changes.appliedAt = Date.now();
      updateEntry(id, changes);
      // Applying sets a follow-up reminder, unless one is already set.
      if (status === 'applied' && !entry.followUpAt && settings.followUpDays > 0) {
        const at = new Date(Date.now() + settings.followUpDays * DAY);
        at.setHours(9, 0, 0, 0);
        setTimeout(() => setFollowUp(id, at.getTime()), 0);
      }
      if (['offer', 'rejected'].includes(status) && entry.followUpAt) setTimeout(() => setFollowUp(id, null), 0);
    },
    [updateEntry, setFollowUp, settings.followUpDays],
  );
  const setNote = useCallback((id, note) => updateEntry(id, { note }), [updateEntry]);
  const addNote = useCallback(
    (id, text) => {
      const entry = trackerRef.current[id];
      if (entry && text.trim()) updateEntry(id, { timeline: addTimeline(entry, { type: 'note', text: text.trim() }) });
    },
    [updateEntry],
  );
  const deleteTimelineItem = useCallback(
    (id, itemId) => {
      const entry = trackerRef.current[id];
      if (entry) updateEntry(id, { timeline: (entry.timeline || []).filter((t) => t.id !== itemId) });
    },
    [updateEntry],
  );
  const setInterview = useCallback(
    (id, at, calendarEventId) => {
      const entry = trackerRef.current[id];
      if (!entry) return;
      updateEntry(id, {
        interviewAt: at,
        calendarEventId: calendarEventId ?? entry.calendarEventId,
        status: at && ['saved', 'applied'].includes(entry.status) ? 'interview' : entry.status,
        timeline: at ? addTimeline(entry, { type: 'interview', text: `Interview on ${new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` }) : entry.timeline,
      });
    },
    [updateEntry],
  );

  // ---------- Hide / Not interested ----------
  const hideJob = useCallback(
    (job, kind = 'hidden') => {
      const item = { jobId: job.id, kind, title: job.title, company: job.company, tags: (job.tags || []).slice(0, 12), at: Date.now() };
      setFeedbackMap((f) => ({ ...f, [job.id]: item }));
      remote(() => sync.putFeedback(job.id, kind, job));
    },
    [setFeedbackMap, remote],
  );
  const unhideJob = useCallback(
    (id) => {
      setFeedbackMap((f) => {
        const next = { ...f };
        delete next[id];
        return next;
      });
      remote(() => sync.deleteFeedback(id));
    },
    [setFeedbackMap, remote],
  );
  const clearHidden = useCallback(() => {
    setFeedbackMap({});
    remote(() => sync.clearFeedback());
  }, [setFeedbackMap, remote]);

  // ---------- Copilot chats ----------
  const activeChat = chats.find((c) => c.id === activeChatId) || null;
  const chat = activeChat?.messages || [];
  /** Replaces the active chat's messages (creating the chat on the first message), or chatId's. Returns the chat id. */
  const activeIdRef = useRef(activeChatId);
  const createdIdRef = useRef(null);
  useEffect(() => {
    activeIdRef.current = activeChatId;
  }, [activeChatId]);
  const setChat = useCallback(
    (updater, chatId) => {
      // Pick the chat id outside the state updater (updaters must stay pure).
      // With chatId, update that chat (a streaming reply keeps writing to the chat it started in,
      // even if the user opens another one). Otherwise the active chat, created on the first message.
      // A chat created moments ago isn't in chatsRef until the next render, so remember it.
      let id = chatId || activeIdRef.current;
      const exists = !!id && (!!chatId || id === createdIdRef.current || chatsRef.current.some((c) => c.id === id));
      if (!exists) {
        id = newChat().id;
        activeIdRef.current = id;
        createdIdRef.current = id;
        setActiveChatId(id);
      }
      setChats((list) => {
        const current = list.find((c) => c.id === id) || { ...newChat(), id };
        const messages = typeof updater === 'function' ? updater(current.messages || []) : updater;
        const updated = { ...current, messages, title: current.title === 'New chat' ? titleFor(messages) : current.title, updatedAt: Date.now() };
        return [updated, ...list.filter((c) => c.id !== id)];
      });
      return id;
    },
    [setChats, setActiveChatId],
  );
  // Save the active chat to the account when it changes (debounced).
  useEffect(() => {
    if (!user || !activeChat?.messages?.length) return undefined;
    const pending = activeChat.messages.some((m) => m.pending);
    if (pending) return undefined;
    const timer = setTimeout(() => remote(() => sync.putChat(activeChat.id, activeChat.title, activeChat.messages)), 600);
    return () => clearTimeout(timer);
  }, [activeChat?.updatedAt, user, remote]);

  const startNewChat = useCallback(() => {
    activeIdRef.current = null;
    setActiveChatId(null);
  }, [setActiveChatId]);
  const openChat = useCallback(
    async (id) => {
      setActiveChatId(id);
      const c = chatsRef.current.find((x) => x.id === id);
      if (c && c.messages === null && userRef.current) {
        try {
          const full = await sync.getChat(id);
          setChats((list) => list.map((x) => (x.id === id ? { ...x, messages: full.messages } : x)));
        } catch {
          setChats((list) => list.map((x) => (x.id === id ? { ...x, messages: [] } : x)));
        }
      }
    },
    [setActiveChatId, setChats],
  );
  const deleteChat = useCallback(
    (id) => {
      setChats((list) => list.filter((c) => c.id !== id));
      if (id === activeIdRef.current) {
        activeIdRef.current = null;
        setActiveChatId(null);
      }
      remote(() => sync.deleteChat(id));
    },
    [setChats, setActiveChatId, remote],
  );
  const renameChat = useCallback((id, title) => {
    setChats((list) => list.map((c) => (c.id === id ? { ...c, title: title.slice(0, 80) } : c)));
    const c = chatsRef.current.find((x) => x.id === id);
    if (c?.messages) remote(() => sync.putChat(id, title, c.messages));
  }, [setChats, remote]);

  const addMatches = useCallback(
    (list) =>
      setMatches((m) => {
        const next = { ...m };
        for (const match of list) next[match.jobId] = { ...match, at: Date.now() };
        return next;
      }),
    [setMatches],
  );

  const profileComplete = Boolean(profile.skills.length && (profile.headline || profile.resume));
  const completeness = useMemo(() => profileCompleteness(profile), [profile]);

  const value = useMemo(
    () => ({
      ready: allLoaded,
      syncing,
      profile,
      setProfile,
      profileComplete,
      completeness,
      tracker,
      saveJob,
      removeJob,
      toggleSave,
      setStatus,
      setNote,
      addNote,
      deleteTimelineItem,
      setFollowUp,
      setInterview,
      isSaved: (id) => Boolean(tracker[id]),
      matches,
      addMatches,
      clearMatches: () => setMatches({}),
      feedback,
      hideJob,
      unhideJob,
      clearHidden,
      isHidden: (id) => Boolean(feedback[id]),
      chats,
      activeChat,
      chat,
      setChat,
      startNewChat,
      openChat,
      deleteChat,
      renameChat,
      settings,
      updateSettings: (changes) => setSettings((s) => ({ ...s, ...changes })),
    }),
    [allLoaded, syncing, profile, profileComplete, completeness, tracker, matches, saveJob, removeJob, toggleSave, setStatus, setNote, addNote,
      deleteTimelineItem, setFollowUp, setInterview, addMatches, feedback, hideJob, unhideJob, clearHidden, chats, activeChat, chat, setChat,
      startNewChat, openChat, deleteChat, renameChat, settings],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}
