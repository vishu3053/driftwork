// Global app state, persisted on-device with AsyncStorage:
// - profile: the user's career profile (used by every AI feature)
// - tracker: saved jobs with an application status pipeline
// - matches: cached AI match scores per job
// - chat: Career Copilot conversation
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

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

  const saveJob = useCallback(
    (job, note = '') =>
      setTracker((t) =>
        t[job.id]
          ? t
          : { ...t, [job.id]: { job, status: 'saved', note, savedAt: Date.now(), updatedAt: Date.now() } },
      ),
    [setTracker],
  );

  const removeJob = useCallback(
    (id) =>
      setTracker((t) => {
        const next = { ...t };
        delete next[id];
        return next;
      }),
    [setTracker],
  );

  const toggleSave = useCallback(
    (job) => (tracker[job.id] ? removeJob(job.id) : saveJob(job)),
    [tracker, removeJob, saveJob],
  );

  const setStatus = useCallback(
    (id, status) =>
      setTracker((t) => (t[id] ? { ...t, [id]: { ...t[id], status, updatedAt: Date.now() } } : t)),
    [setTracker],
  );

  const setNote = useCallback(
    (id, note) => setTracker((t) => (t[id] ? { ...t, [id]: { ...t[id], note } } : t)),
    [setTracker],
  );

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
      ready: loadedCount >= 4,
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
    [loadedCount, profile, profileComplete, tracker, matches, chat, saveJob, removeJob, toggleSave, setStatus, setNote, addMatches],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}
