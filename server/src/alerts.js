// Saved searches and job alerts.
//
// Each saved search remembers which job ids the user has already seen. New matching jobs are
// reported by GET /api/me/searches (the app checks when it opens and shows a notification), and
// pushed through Expo's free push service to any registered device when the job cache refreshes.
import { db } from './db.js';
import { HttpError } from './auth.js';
import { searchJobs } from './jobs.js';

const MAX_SEARCHES = 20;
const FILTER_KEYS = ['q', 'category', 'jobType', 'location', 'minSalary'];

function cleanFilters(filters = {}) {
  const out = {};
  for (const key of FILTER_KEYS) {
    if (filters[key] == null || filters[key] === '') continue;
    out[key] = key === 'minSalary' ? Number(filters[key]) || undefined : String(filters[key]).slice(0, 100);
  }
  if (!Object.keys(out).length) throw new HttpError(400, 'Add a keyword or a filter before saving a search.');
  return out;
}

const toQuery = (f, extra = {}) => ({
  query: f.q,
  category: f.category,
  jobType: f.jobType,
  location: f.location,
  minSalary: f.minSalary,
  sort: 'date',
  limit: 200,
  ...extra,
});

export const describeFilters = (f) =>
  [f.q && `"${f.q}"`, f.category, f.jobType?.replace('_', ' '), f.location, f.minSalary && `$${Math.round(f.minSalary / 1000)}k+`]
    .filter(Boolean)
    .join(' · ');

async function withNewJobs(row) {
  const filters = JSON.parse(row.filters);
  const seen = new Set(JSON.parse(row.seen_ids));
  const jobs = await searchJobs(toQuery(filters));
  const fresh = jobs.filter((j) => !seen.has(j.id));
  return {
    id: row.id,
    name: row.name,
    filters,
    summary: describeFilters(filters),
    notify: Boolean(row.notify),
    total: jobs.length,
    newCount: fresh.length,
    newJobs: fresh.slice(0, 5).map((j) => ({ id: j.id, title: j.title, company: j.company })),
    createdAt: row.created_at,
  };
}

export async function listSearches(userId) {
  const rows = db.prepare('SELECT * FROM saved_searches WHERE user_id = ? ORDER BY created_at DESC').all(userId);
  return { searches: await Promise.all(rows.map(withNewJobs)) };
}

export async function createSearch(userId, { name, filters, notify = true }) {
  const clean = cleanFilters(filters);
  const count = db.prepare('SELECT COUNT(*) n FROM saved_searches WHERE user_id = ?').get(userId).n;
  if (count >= MAX_SEARCHES) throw new HttpError(400, `You can save up to ${MAX_SEARCHES} searches. Delete one first.`);
  // Jobs already on the board count as seen, so only later postings trigger alerts.
  const current = await searchJobs(toQuery(clean));
  const now = Date.now();
  const id = db
    .prepare('INSERT INTO saved_searches (user_id, name, filters, notify, seen_ids, last_checked, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(userId, String(name || describeFilters(clean)).slice(0, 80), JSON.stringify(clean), notify ? 1 : 0, JSON.stringify(current.map((j) => j.id)), now, now)
    .lastInsertRowid;
  return withNewJobs(db.prepare('SELECT * FROM saved_searches WHERE id = ?').get(id));
}

const ownSearch = (userId, id) => {
  const row = db.prepare('SELECT * FROM saved_searches WHERE id = ? AND user_id = ?').get(Number(id), userId);
  if (!row) throw new HttpError(404, 'Saved search not found.');
  return row;
};

export async function updateSearch(userId, id, { notify, name }) {
  const row = ownSearch(userId, id);
  db.prepare('UPDATE saved_searches SET notify = ?, name = ? WHERE id = ?').run(
    notify == null ? row.notify : notify ? 1 : 0,
    name ? String(name).slice(0, 80) : row.name,
    row.id,
  );
  return withNewJobs(ownSearch(userId, id));
}

/** Marks every current match as seen (the user opened the search). */
export async function markSearchSeen(userId, id) {
  const row = ownSearch(userId, id);
  const jobs = await searchJobs(toQuery(JSON.parse(row.filters)));
  const seen = [...new Set([...JSON.parse(row.seen_ids), ...jobs.map((j) => j.id)])].slice(-3000);
  db.prepare('UPDATE saved_searches SET seen_ids = ?, last_checked = ? WHERE id = ?').run(JSON.stringify(seen), Date.now(), row.id);
  return withNewJobs(ownSearch(userId, id));
}

export function deleteSearch(userId, id) {
  ownSearch(userId, id);
  db.prepare('DELETE FROM saved_searches WHERE id = ?').run(Number(id));
  return { ok: true };
}

// ---------- Push (Expo push service, free) ----------
export function registerPushToken(userId, { token, platform }) {
  token = String(token || '');
  if (!/^(ExponentPushToken|ExpoPushToken)\[[\w-]+\]$/.test(token)) throw new HttpError(400, 'Invalid push token.');
  db.prepare(
    `INSERT INTO push_tokens (token, user_id, platform, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform`,
  ).run(token, userId, String(platform || '').slice(0, 20), Date.now());
  return { ok: true };
}

export function removePushToken(userId, token) {
  db.prepare('DELETE FROM push_tokens WHERE token = ? AND user_id = ?').run(String(token || ''), userId);
  return { ok: true };
}

const notified = new Map(); // search id -> job ids already pushed

/** Called after the job cache refreshes: push new matches for saved searches with alerts on. */
export async function pushNewMatches() {
  const rows = db
    .prepare(
      `SELECT s.*, GROUP_CONCAT(p.token) AS tokens FROM saved_searches s
       JOIN push_tokens p ON p.user_id = s.user_id WHERE s.notify = 1 GROUP BY s.id`,
    )
    .all();
  const messages = [];
  for (const row of rows) {
    const result = await withNewJobs(row);
    const already = notified.get(row.id) || new Set();
    const unseen = result.newJobs.filter((j) => !already.has(j.id));
    if (!unseen.length) continue;
    unseen.forEach((j) => already.add(j.id));
    notified.set(row.id, already);
    const first = unseen[0];
    for (const to of row.tokens.split(',')) {
      messages.push({
        to,
        title: `${result.newCount} new ${result.newCount === 1 ? 'job' : 'jobs'}: ${row.name}`,
        body: `${first.title} at ${first.company}${result.newCount > 1 ? ` and ${result.newCount - 1} more` : ''}`,
        data: { url: `/searches?open=${row.id}` },
        sound: 'default',
        channelId: 'default', // the Android channel the app creates (utils/notify.js)
        priority: 'high',
      });
    }
  }
  if (!messages.length) return 0;
  try {
    for (let i = 0; i < messages.length; i += 100) {
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(messages.slice(i, i + 100)),
      });
      const body = await res.json().catch(() => ({}));
      // Forget tokens for uninstalled apps.
      (body.data || []).forEach((ticket, k) => {
        if (ticket.details?.error === 'DeviceNotRegistered') db.prepare('DELETE FROM push_tokens WHERE token = ?').run(messages[i + k].to);
      });
    }
  } catch (err) {
    console.warn('[alerts] Push failed:', err.message);
  }
  return messages.length;
}
