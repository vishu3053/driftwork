// All network calls to the Driftwork API server live here.
// If the server isn't reachable, job browsing falls back to bundled sample
// data so the app is always demo-able; AI features need the server.
import seedJobs from '../data/seedJobs.json';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');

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

function filterOffline({ q = '', category, jobType }) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  return offlineJobs.filter((job) => {
    if (category && job.category !== category) return false;
    if (jobType && job.jobType !== jobType) return false;
    const hay = `${job.title} ${job.company} ${job.tags.join(' ')} ${job.description}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

/** Returns { jobs, live, offline } */
export async function fetchJobs(filters = {}) {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.jobType) params.set('jobType', filters.jobType);
  if (filters.location) params.set('location', filters.location);
  if (filters.minSalary) params.set('minSalary', String(filters.minSalary));
  params.set('limit', '200');
  try {
    const data = await request(`/api/jobs?${params}`, { timeout: 20000 });
    return { jobs: data.jobs, live: data.live, offline: false };
  } catch {
    return { jobs: filterOffline(filters), live: false, offline: true };
  }
}

export async function fetchJob(id) {
  try {
    const data = await request(`/api/jobs/${encodeURIComponent(id)}`, { timeout: 15000 });
    return data.job;
  } catch {
    return offlineJobs.find((j) => j.id === id) || null;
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
};

// ---------- Cloud sync (signed-in users) ----------
export const sync = {
  getProfile: () => request('/api/me/profile').then((d) => d.profile),
  putProfile: (profile) => post('/api/me/profile', { profile }, 'PUT'),
  mergeTracker: (tracker) => post('/api/me/tracker/merge', { tracker }).then((d) => d.tracker),
  putEntry: (jobId, entry) => post(`/api/me/tracker/${encodeURIComponent(jobId)}`, entry, 'PUT'),
  deleteEntry: (jobId) => request(`/api/me/tracker/${encodeURIComponent(jobId)}`, { method: 'DELETE' }),
};

// ---------- AI ----------
export const ai = {
  match: (profile, jobIds) =>
    // `offline: true` marks keyword-based scores from the server's free fallback (no Claude credentials).
    request('/api/ai/match', { method: 'POST', body: JSON.stringify({ profile, jobIds }) }).then((d) =>
      d.matches.map((m) => ({ ...m, offline: d.mode === 'offline' })),
    ),
  tailor: (profile, jobId) =>
    request('/api/ai/tailor', { method: 'POST', body: JSON.stringify({ profile, jobId }) }).then((d) => d.result),
  interview: (profile, jobId) =>
    request('/api/ai/interview', { method: 'POST', body: JSON.stringify({ profile, jobId }) }).then((d) => d.result),
  chat: (profile, history) =>
    request('/api/agent/chat', { method: 'POST', body: JSON.stringify({ profile, history }), timeout: 180000 }),
};
