// All network calls to the Driftwork API server live here.
// If the server isn't reachable, job browsing falls back to bundled sample
// data so the app is always demo-able; AI features need the server.
import seedJobs from '../data/seedJobs.json';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');

const offlineJobs = seedJobs.map((j) => ({ ...j, source: 'Driftwork sample', companyLogo: null }));

async function request(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeout || 90000);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...options,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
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

/** Returns { jobs, source, offline } */
export async function fetchJobs(filters = {}) {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.jobType) params.set('jobType', filters.jobType);
  if (filters.location) params.set('location', filters.location);
  if (filters.minSalary) params.set('minSalary', String(filters.minSalary));
  try {
    const data = await request(`/api/jobs?${params}`, { timeout: 20000 });
    return { jobs: data.jobs, source: data.source, offline: false };
  } catch {
    return { jobs: filterOffline(filters), source: 'Offline sample data', offline: true };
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

// ---------- AI ----------
export const ai = {
  match: (profile, jobIds) =>
    request('/api/ai/match', { method: 'POST', body: JSON.stringify({ profile, jobIds }) }).then((d) => d.matches),
  tailor: (profile, jobId) =>
    request('/api/ai/tailor', { method: 'POST', body: JSON.stringify({ profile, jobId }) }).then((d) => d.result),
  interview: (profile, jobId) =>
    request('/api/ai/interview', { method: 'POST', body: JSON.stringify({ profile, jobId }) }).then((d) => d.result),
  chat: (profile, history) =>
    request('/api/agent/chat', { method: 'POST', body: JSON.stringify({ profile, history }), timeout: 180000 }),
};
