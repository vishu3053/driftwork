// Per-user data stored in SQLite: career profile and application tracker.
import { db, transaction } from './db.js';
import { HttpError } from './auth.js';

const STATUSES = new Set(['saved', 'applied', 'interview', 'offer', 'rejected']);
const MAX_PROFILE_BYTES = 60_000;

export function getProfile(userId) {
  const row = db.prepare('SELECT data, updated_at FROM profiles WHERE user_id = ?').get(userId);
  return row ? { profile: JSON.parse(row.data), updatedAt: row.updated_at } : { profile: null, updatedAt: 0 };
}

export function saveProfile(userId, profile) {
  const data = JSON.stringify(profile || {});
  if (data.length > MAX_PROFILE_BYTES) throw new HttpError(413, 'Profile is too large.');
  const now = Date.now();
  db.prepare(
    `INSERT INTO profiles (user_id, data, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
  ).run(userId, data, now);
  return { updatedAt: now };
}

const rowToEntry = (r) => ({
  job: JSON.parse(r.job),
  status: r.status,
  note: r.note,
  savedAt: r.saved_at,
  updatedAt: r.updated_at,
});

export function getTracker(userId) {
  const rows = db.prepare('SELECT * FROM tracker WHERE user_id = ? ORDER BY updated_at DESC').all(userId);
  return Object.fromEntries(rows.map((r) => [r.job_id, rowToEntry(r)]));
}

function validEntry(entry) {
  if (!entry?.job?.id || typeof entry.job.title !== 'string') throw new HttpError(400, 'Invalid job.');
  const status = STATUSES.has(entry.status) ? entry.status : 'saved';
  const job = JSON.stringify(entry.job);
  if (job.length > 20_000) throw new HttpError(413, 'Job is too large.');
  return { status, job, note: String(entry.note || '').slice(0, 500) };
}

const upsertSql = `INSERT INTO tracker (user_id, job_id, job, status, note, saved_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(user_id, job_id) DO UPDATE SET
    job = excluded.job, status = excluded.status, note = excluded.note, updated_at = excluded.updated_at
  WHERE excluded.updated_at >= tracker.updated_at`;

export function upsertTrackerEntry(userId, jobId, entry) {
  const { status, job, note } = validEntry({ ...entry, job: { ...entry.job, id: jobId } });
  const now = Date.now();
  db.prepare(upsertSql).run(userId, jobId, job, status, note, entry.savedAt || now, entry.updatedAt || now);
  return getTracker(userId)[jobId];
}

export function deleteTrackerEntry(userId, jobId) {
  db.prepare('DELETE FROM tracker WHERE user_id = ? AND job_id = ?').run(userId, jobId);
}

/**
 * Merges a device's local tracker into the account (used right after sign-in,
 * so jobs saved as a guest aren't lost). Newer `updatedAt` wins per job.
 */
export function mergeTracker(userId, entries = {}) {
  const list = Object.values(entries).slice(0, 500);
  const stmt = db.prepare(upsertSql);
  transaction(() => {
    for (const entry of list) {
      const { status, job, note } = validEntry(entry);
      stmt.run(userId, entry.job.id, job, status, note, entry.savedAt || Date.now(), entry.updatedAt || Date.now());
    }
  });
  return getTracker(userId);
}
