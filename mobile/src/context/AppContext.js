// Global app state, cached on-device with AsyncStorage:
// - profile: the user's career profile (used by every AI feature)
// - tracker: saved jobs with an application status pipeline
// - matches: cached AI match scores per job
// - chat: Career Copilot conversation
// When signed in, profile + tracker are also synced to the server's SQLite
// database, so they follow the account to other devices. Guests stay local.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from './AuthContext';
import { sync } from '../api/client';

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
  resume: '',
};

const KEYS = { profile: 'dw.profile', tracker: 'dw.tracker', matches: 'dw.matches', chat: 'dw.chat' };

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
  const [chat, setChat] = usePersisted(KEYS.chat, [], ready);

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
  const synced = useRef(false);
  const [syncing, setSyncing] = useState(false);
  const allLoaded = loadedCount >= 4;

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
      Promise.all([sync.getProfile(), sync.mergeTracker(trackerRef.current)])
        .then(async ([remoteProfile, mergedTracker]) => {
          setTracker(mergedTracker);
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
      setChat([]);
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

  const setStatus = useCallback((id, status) => updateEntry(id, { status }), [updateEntry]);
  const setNote = useCallback((id, note) => updateEntry(id, { note }), [updateEntry]);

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

  const value = useMemo(
    () => ({
      ready: allLoaded,
      syncing,
      profile,
      setProfile,
      profileComplete,
      tracker,
      saveJob,
      removeJob,
      toggleSave,
      setStatus,
      setNote,
      isSaved: (id) => Boolean(tracker[id]),
      matches,
      addMatches,
      clearMatches: () => setMatches({}),
      chat,
      setChat,
    }),
    [allLoaded, syncing, profile, profileComplete, tracker, matches, chat, saveJob, removeJob, toggleSave, setStatus, setNote, addMatches],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}
