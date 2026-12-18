// Job service: refreshes each source on its own schedule, stores the results in
// SQLite, de-duplicates across sources, and serves search + market stats.
// Falls back to bundled sample jobs if every source is unreachable.
import { readFileSync } from 'node:fs';
import { db, transaction } from './db.js';
import { SOURCES } from './sources.js';

const seedJobs = JSON.parse(readFileSync(new URL('./data/seedJobs.json', import.meta.url), 'utf8')).map((job) => ({
  ...job,
  source: 'Driftwork sample',
  companyLogo: null,
}));

const USE_LIVE = process.env.USE_LIVE_JOBS !== 'false';
const MAX_AGE_DAYS = 45;
const RETRY_AFTER_FAIL_MS = 30 * 60 * 1000;

let memory = null; // { jobs, live, sources } rebuilt after each refresh
let refreshing = null;

const getSourceRow = db.prepare('SELECT * FROM sources WHERE name = ?');
const setSourceRow = db.prepare(
  `INSERT INTO sources (name, fetched_at, ok, count, error) VALUES (?, ?, ?, ?, ?)
   ON CONFLICT(name) DO UPDATE SET fetched_at = excluded.fetched_at, ok = excluded.ok, count = excluded.count, error = excluded.error`,
);

function isDue(source) {
  const row = getSourceRow.get(source.name);
  if (!row) return true;
  const wait = row.ok ? source.everyHours * 3600 * 1000 : RETRY_AFTER_FAIL_MS;
  return Date.now() - row.fetched_at > wait;
}

async function refreshSource(source) {
  try {
    const jobs = (await source.fetch()).filter((j) => j.id && j.title && j.company && j.url);
    if (!jobs.length) throw new Error('no jobs returned');
    const now = Date.now();
    transaction(() => {
      db.prepare('DELETE FROM jobs WHERE source = ?').run(source.name);
      const insert = db.prepare(
        'INSERT OR REPLACE INTO jobs (id, source, data, published_at, fetched_at) VALUES (?, ?, ?, ?, ?)',
      );
      for (const job of jobs) {
        const full = { ...job, description: job.description.slice(0, 8000), source: source.name };
        insert.run(job.id, source.name, JSON.stringify(full), job.publishedAt, now);
      }
      setSourceRow.run(source.name, now, 1, jobs.length, null);
    });
    console.log(`[jobs] ${source.name}: ${jobs.length} jobs`);
  } catch (err) {
    setSourceRow.run(source.name, Date.now(), 0, 0, String(err.message).slice(0, 200));
    console.warn(`[jobs] ${source.name} failed: ${err.message}`);
  }
}

const dedupeKey = (j) =>
  `${j.title}|${j.company}`.toLowerCase().replace(/\(.*?\)|[^a-z0-9|]+/g, '');

function rebuildMemory() {
  const cutoff = new Date(Date.now() - MAX_AGE_DAYS * 86400000).toISOString();
  const rows = db.prepare('SELECT data FROM jobs WHERE published_at >= ? ORDER BY published_at DESC').all(cutoff);
  const seen = new Set();
  const jobs = [];
  for (const { data } of rows) {
    const job = JSON.parse(data);
    const key = dedupeKey(job);
    if (seen.has(key)) continue; // the same job posted on several boards
    seen.add(key);
    jobs.push(job);
  }
  const sources = db.prepare('SELECT name, fetched_at, ok, count, error FROM sources').all();
  memory = jobs.length ? { jobs, live: true, sources } : { jobs: seedJobs, live: false, sources };
}

/** Refreshes any sources that are due (in parallel), then rebuilds the in-memory index. */
export function refreshJobs({ force = false } = {}) {
  if (!USE_LIVE) {
    memory = { jobs: seedJobs, live: false, sources: [] };
    return Promise.resolve(memory);
  }
  if (refreshing) return refreshing;
  const due = SOURCES.filter((s) => force || isDue(s));
  if (!due.length && memory) return Promise.resolve(memory);
  refreshing = Promise.all(due.map(refreshSource))
    .then(() => {
      rebuildMemory();
      return memory;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function getAllJobs() {
  if (!memory) {
    rebuildMemory(); // serve what's cached in the DB immediately
    if (!memory.live) await refreshJobs(); // first run: wait for the first fetch
    else refreshJobs(); // otherwise refresh in the background
  } else {
    refreshJobs(); // no-op unless a source is due
  }
  return memory;
}

export async function getJobById(id) {
  const { jobs } = await getAllJobs();
  const hit = jobs.find((j) => j.id === id);
  if (hit) return hit;
  const row = db.prepare('SELECT data FROM jobs WHERE id = ?').get(id);
  return row ? JSON.parse(row.data) : seedJobs.find((j) => j.id === id) || null;
}

/**
 * @param {{query?: string, category?: string, jobType?: string, location?: string,
 *          minSalary?: number, source?: string, limit?: number}} filters
 */
export async function searchJobs(filters = {}) {
  const { jobs } = await getAllJobs();
  const terms = (filters.query || '').toLowerCase().split(/\s+/).filter(Boolean);

  const results = jobs.filter((job) => {
    if (filters.category && job.category !== filters.category) return false;
    if (filters.jobType && job.jobType !== filters.jobType) return false;
    if (filters.source && job.source !== filters.source) return false;
    if (filters.location) {
      const loc = job.location.toLowerCase();
      const wanted = filters.location.toLowerCase();
      if (!loc.includes(wanted) && !/worldwide|anywhere|global/.test(loc)) return false;
    }
    if (filters.minSalary && (job.salaryMax || 0) < filters.minSalary) return false;
    if (!terms.length) return true;
    const hay = `${job.title} ${job.company} ${job.category} ${job.tags.join(' ')} ${job.description}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });

  results.sort((a, b) => {
    const at = terms.some((t) => a.title.toLowerCase().includes(t)) ? 1 : 0;
    const bt = terms.some((t) => b.title.toLowerCase().includes(t)) ? 1 : 0;
    if (at !== bt) return bt - at;
    return b.publishedAt.localeCompare(a.publishedAt);
  });

  return results.slice(0, filters.limit || 60);
}

export async function getCategories() {
  const { jobs } = await getAllJobs();
  const counts = {};
  for (const j of jobs) counts[j.category] = (counts[j.category] || 0) + 1;
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count }));
}

export async function getSourceStatus() {
  const { sources, live, jobs } = await getAllJobs();
  return {
    live,
    total: jobs.length,
    sources: SOURCES.map((s) => {
      const row = sources.find((r) => r.name === s.name);
      return {
        name: s.name,
        site: s.site,
        ok: row ? !!row.ok : null,
        count: row?.count || 0,
        lastFetched: row?.fetched_at || null,
        error: row?.error || null,
      };
    }),
  };
}

export async function getMarketInsights(query = '') {
  const matches = await searchJobs({ query, limit: 2000 });
  const tagCounts = {};
  for (const job of matches) for (const t of job.tags) tagCounts[t] = (tagCounts[t] || 0) + 1;
  const salaries = matches.filter((j) => j.salaryMin && j.salaryMax);
  const avg = (arr) => (arr.length ? Math.round(arr.reduce((s, n) => s + n, 0) / arr.length) : null);
  const locations = {};
  for (const job of matches) locations[job.location] = (locations[job.location] || 0) + 1;
  return {
    query,
    totalOpenings: matches.length,
    topSkills: Object.entries(tagCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([skill, count]) => ({ skill, count })),
    averageSalaryMinUSD: avg(salaries.map((j) => j.salaryMin)),
    averageSalaryMaxUSD: avg(salaries.map((j) => j.salaryMax)),
    jobsWithSalaryInfo: salaries.length,
    topLocations: Object.entries(locations)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([location, count]) => ({ location, count })),
  };
}
