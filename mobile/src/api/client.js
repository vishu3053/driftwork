// All network calls to the Driftwork API server live here.
// If the server isn't reachable, job browsing falls back to bundled sample
// data so the app is always demo-able; AI features need the server.
import { fetch as streamingFetch } from 'expo/fetch';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import seedJobs from '../data/seedJobs.json';

// On a phone, "localhost" is the phone itself. In development the app is loaded from your computer's
// dev server (Expo's hostUri, e.g. 172.20.10.2:8081), so the API on that same computer is used instead.
function resolveApiUrl() {
  const configured = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');
  if (Platform.OS === 'web' || !__DEV__) return configured;
  const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
  if (!devHost || !/\/\/(localhost|127\.0\.0\.1)(:|$)/.test(configured)) return configured;
  return configured.replace(/\/\/(localhost|127\.0\.0\.1)/, `//${devHost}`);
}
export const API_URL = resolveApiUrl();

// Session token, set by AuthContext after login. Sent as a Bearer token.
let authToken = null;
export function setAuthToken(token) {
  authToken = token || null;
}

const offlineJobs = seedJobs.map((j) => ({ ...j, source: 'Driftwork sample', companyLogo: null }));

async function request(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeout || 90000);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = new Error(data.error || `Request failed (${res.status})`);
      error.status = res.status;
      error.code = data.code;
      throw error;
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('The request timed out. Is the server running?');
    if (err instanceof TypeError) {
      throw new Error(`Can't reach the Driftwork server at ${API_URL}. Start it with "npm run dev" in /server.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// The latest live job list is kept on the device, so browsing (and saved jobs) work offline.
const CACHE_KEY = 'dw.jobcache';
let memoryCache = null;
async function readCache() {
  if (memoryCache) return memoryCache;
  try {
    memoryCache = JSON.parse((await AsyncStorage.getItem(CACHE_KEY)) || 'null');
  } catch {
    memoryCache = null;
  }
  return memoryCache;
}
function writeCache(jobs) {
  memoryCache = { jobs: jobs.slice(0, 300), at: Date.now() };
  AsyncStorage.setItem(CACHE_KEY, JSON.stringify(memoryCache)).catch(() => {});
}

function salaryValue(j) {
  return j.salaryMax || j.salaryMin || 0;
}

function filterOffline({ q = '', category, jobType, minSalary, sort }, source = offlineJobs) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = source.filter((job) => {
    if (minSalary && (job.salaryMax || 0) < minSalary) return false;
    if (category && job.category !== category) return false;
    if (jobType && job.jobType !== jobType) return false;
    const hay = `${job.title} ${job.company} ${job.tags.join(' ')} ${job.description}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
  if (sort === 'salary') list.sort((a, b) => salaryValue(b) - salaryValue(a));
  else if (sort === 'date') list.sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
  return list;
}

/** Returns { jobs, live, offline, cachedAt } (cachedAt: when the offline copy was saved, if any). */
export async function fetchJobs(filters = {}) {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.jobType) params.set('jobType', filters.jobType);
  if (filters.location) params.set('location', filters.location);
  if (filters.minSalary) params.set('minSalary', String(filters.minSalary));
  if (filters.sort && filters.sort !== 'relevance') params.set('sort', filters.sort);
  params.set('limit', '200');
  try {
    const data = await request(`/api/jobs?${params}`, { timeout: 20000 });
    // Cache the unfiltered list for offline use.
    if (data.live && !filters.q && !filters.category && !filters.jobType && !filters.minSalary) writeCache(data.jobs);
    return { jobs: data.jobs, live: data.live, offline: false };
  } catch {
    const cache = await readCache();
    if (cache?.jobs?.length) return { jobs: filterOffline(filters, cache.jobs), live: false, offline: true, cachedAt: cache.at };
    return { jobs: filterOffline(filters), live: false, offline: true };
  }
}

/** A company's page: all its open roles. */
export const fetchCompany = (name) => request(`/api/companies/${encodeURIComponent(name)}`, { timeout: 20000 }).then((d) => d.company);

/** Skill suggestions as the user types. */
export const fetchSkillSuggestions = (q) =>
  request(`/api/skills?q=${encodeURIComponent(q)}`, { timeout: 8000 }).then((d) => d.skills).catch(() => []);

export async function fetchJob(id) {
  try {
    const data = await request(`/api/jobs/${encodeURIComponent(id)}`, { timeout: 15000 });
    return data.job;
  } catch {
    const cache = await readCache();
    return cache?.jobs?.find((j) => j.id === id) || offlineJobs.find((j) => j.id === id) || null;
  }
}

export function getCategoriesFrom(jobs) {
  return [...new Set(jobs.map((j) => j.category))].sort();
}

/** Which job boards the server pulls from, and when each was last refreshed. */
export const fetchSources = () => request('/api/sources', { timeout: 15000 });

/** Server status, including whether AI is live or running on free offline fallbacks. */
export const fetchHealth = () => request('/api/health', { timeout: 15000 });

// ---------- Accounts ----------
const post = (path, body, method = 'POST') => request(path, { method, body: JSON.stringify(body) });

export const auth = {
  signup: (name, email, password) => post('/api/auth/signup', { name, email, password }),
  login: (email, password) => post('/api/auth/login', { email, password }),
  me: () => request('/api/me', { timeout: 15000 }).then((d) => d.user),
  deleteAccount: () => request('/api/me', { method: 'DELETE' }),
  // Password reset: email a 6-digit code, then trade it (with a new password) for a session.
  forgotPassword: (email) => post('/api/auth/forgot-password', { email }),
  resetPassword: (email, code, password) => post('/api/auth/reset-password', { email, code, password }),
  // Google / Apple: trade the provider's ID token for a session.
  social: (provider, idToken, name) => post(`/api/auth/social/${provider}`, { idToken, name }),
  resendVerification: () => post('/api/me/verify-email/resend', {}),
  verifyEmail: (code) => post('/api/me/verify-email', { code }).then((d) => d.user),
  changePassword: (currentPassword, newPassword) => post('/api/me/password', { currentPassword, newPassword }),
  requestEmailChange: (newEmail, password) => post('/api/me/email', { newEmail, password }),
  confirmEmailChange: (code) => post('/api/me/email/confirm', { code }).then((d) => d.user),
};

// ---------- Cloud sync (signed-in users) ----------
export const sync = {
  getProfile: () => request('/api/me/profile').then((d) => d.profile),
  putProfile: (profile) => post('/api/me/profile', { profile }, 'PUT'),
  mergeTracker: (tracker) => post('/api/me/tracker/merge', { tracker }).then((d) => d.tracker),
  putEntry: (jobId, entry) => post(`/api/me/tracker/${encodeURIComponent(jobId)}`, entry, 'PUT'),
  deleteEntry: (jobId) => request(`/api/me/tracker/${encodeURIComponent(jobId)}`, { method: 'DELETE' }),
  getFeedback: () => request('/api/me/feedback').then((d) => d.feedback),
  putFeedback: (jobId, kind, job) =>
    post(`/api/me/feedback/${encodeURIComponent(jobId)}`, { kind, job: { title: job.title, company: job.company, tags: job.tags } }, 'PUT'),
  deleteFeedback: (jobId) => request(`/api/me/feedback/${encodeURIComponent(jobId)}`, { method: 'DELETE' }),
  clearFeedback: () => request('/api/me/feedback', { method: 'DELETE' }),
  listChats: () => request('/api/me/chats').then((d) => d.chats),
  getChat: (id) => request(`/api/me/chats/${encodeURIComponent(id)}`),
  putChat: (id, title, messages) => post(`/api/me/chats/${encodeURIComponent(id)}`, { title, messages }, 'PUT'),
  deleteChat: (id) => request(`/api/me/chats/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};

// ---------- Saved searches + job alerts ----------
export const searches = {
  list: () => request('/api/me/searches', { timeout: 30000 }).then((d) => d.searches),
  create: (filters, name) => post('/api/me/searches', { filters, name }),
  setNotify: (id, notify) => post(`/api/me/searches/${id}`, { notify }, 'PATCH'),
  markSeen: (id) => post(`/api/me/searches/${id}/seen`, {}),
  remove: (id) => request(`/api/me/searches/${id}`, { method: 'DELETE' }),
  registerPushToken: (token, platform) => post('/api/me/push-tokens', { token, platform }),
};

export const fetchUsage = () => request('/api/me/usage', { timeout: 15000 });

// ---------- AI ----------
export const ai = {
  match: (profile, jobIds) =>
    // `offline: true` marks keyword-based scores from the server's free fallback
    // (no AI credentials, or today's AI limit is used up).
    request('/api/ai/match', { method: 'POST', body: JSON.stringify({ profile, jobIds }) }).then((d) =>
      d.matches.map((m) => ({ ...m, offline: d.mode === 'offline', reason: d.reason })),
    ),
  // Without AI (or past the daily limit) the server returns a basic version built from the profile: `offline` says why.
  tailor: (profile, jobId) =>
    request('/api/ai/tailor', { method: 'POST', body: JSON.stringify({ profile, jobId }) }).then((d) => ({ ...d.result, offline: d.mode === 'offline' ? d.reason : null })),
  interview: (profile, jobId) =>
    request('/api/ai/interview', { method: 'POST', body: JSON.stringify({ profile, jobId }) }).then((d) => ({ ...d.result, offline: d.mode === 'offline' ? d.reason : null })),
  chat: (profile, history) =>
    request('/api/agent/chat', { method: 'POST', body: JSON.stringify({ profile, history }), timeout: 180000 }),
  /** Resume PDF (base64) -> { fields, resume, mode }. */
  importResume: (base64) => request('/api/ai/resume', { method: 'POST', body: JSON.stringify({ base64 }), timeout: 120000 }),
  /** Voice clip (base64) -> transcript text. */
  transcribe: (base64, mimeType) =>
    request('/api/ai/transcribe', { method: 'POST', body: JSON.stringify({ base64, mimeType }), timeout: 60000 }).then((d) => d.text),
  /**
   * Streaming Copilot. Calls onStep(step) as tools run and onText(delta) as the reply is written,
   * then resolves with the full result. Falls back to the non-streaming route if streaming isn't available.
   */
  chatStream: async (profile, history, { onStep, onText, signal } = {}) => {
    let res;
    try {
      res = await streamingFetch(`${API_URL}/api/agent/chat/stream`, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) },
        body: JSON.stringify({ profile, history }),
      });
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      throw new Error(`Can't reach the Driftwork server at ${API_URL}. Start it with "npm run dev" in /server.`);
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const error = new Error(data.error || `Request failed (${res.status})`);
      error.status = res.status;
      throw error;
    }
    if (!res.body?.getReader) return ai.chat(profile, history);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let result = null;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let cut;
      while ((cut = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        const event = block.match(/^event: (\w+)/m)?.[1];
        const raw = block.match(/^data: (.*)$/m)?.[1];
        if (!event || !raw) continue;
        const data = JSON.parse(raw);
        if (event === 'text') onText?.(data.delta);
        else if (event === 'step') onStep?.(data);
        else if (event === 'done') result = data;
        else if (event === 'error') {
          const error = new Error(data.error);
          error.status = data.status;
          error.code = data.code;
          throw error;
        }
      }
    }
    if (!result) throw new Error('The connection closed before the reply finished. Please try again.');
    return result;
  },
};
