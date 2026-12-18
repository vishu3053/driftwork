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
  ...parseExtra(r.extra),
  savedAt: r.saved_at,
  updatedAt: r.updated_at,
});

export function getTracker(userId) {
  const rows = db.prepare('SELECT * FROM tracker WHERE user_id = ? ORDER BY updated_at DESC').all(userId);
  return Object.fromEntries(rows.map((r) => [r.job_id, rowToEntry(r)]));
}

// Extra per-application fields, kept in one JSON column.
const EXTRA_KEYS = ['timeline', 'followUpAt', 'followUpNote', 'interviewAt', 'appliedAt', 'calendarEventId'];
function parseExtra(raw) {
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
}
function validExtra(entry) {
  const extra = {};
  for (const key of EXTRA_KEYS) if (entry[key] != null) extra[key] = entry[key];
  if (Array.isArray(extra.timeline)) {
    extra.timeline = extra.timeline.slice(-100).map((t) => ({
      id: String(t.id || '').slice(0, 40),
      at: Number(t.at) || Date.now(),
      type: ['note', 'status', 'reminder', 'interview'].includes(t.type) ? t.type : 'note',
      text: String(t.text || '').slice(0, 1000),
    }));
  } else delete extra.timeline;
  for (const k of ['followUpAt', 'interviewAt', 'appliedAt']) if (extra[k] != null) extra[k] = Number(extra[k]) || null;
  if (extra.calendarEventId != null) extra.calendarEventId = String(extra.calendarEventId).slice(0, 200);
  if (extra.followUpNote != null) extra.followUpNote = String(extra.followUpNote).slice(0, 200);
  const json = JSON.stringify(extra);
  if (json.length > 60_000) throw new HttpError(413, 'Too many notes on this application.');
  return json;
}

function validEntry(entry) {
  if (!entry?.job?.id || typeof entry.job.title !== 'string') throw new HttpError(400, 'Invalid job.');
  const status = STATUSES.has(entry.status) ? entry.status : 'saved';
  const job = JSON.stringify(entry.job);
  if (job.length > 20_000) throw new HttpError(413, 'Job is too large.');
  return { status, job, note: String(entry.note || '').slice(0, 500), extra: validExtra(entry) };
}

const upsertSql = `INSERT INTO tracker (user_id, job_id, job, status, note, extra, saved_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(user_id, job_id) DO UPDATE SET
    job = excluded.job, status = excluded.status, note = excluded.note, extra = excluded.extra, updated_at = excluded.updated_at
  WHERE excluded.updated_at >= tracker.updated_at`;

export function upsertTrackerEntry(userId, jobId, entry) {
  const { status, job, note, extra } = validEntry({ ...entry, job: { ...entry.job, id: jobId } });
  const now = Date.now();
  db.prepare(upsertSql).run(userId, jobId, job, status, note, extra, entry.savedAt || now, entry.updatedAt || now);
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
      const { status, job, note, extra } = validEntry(entry);
      stmt.run(userId, entry.job.id, job, status, note, extra, entry.savedAt || Date.now(), entry.updatedAt || Date.now());
    }
  });
  return getTracker(userId);
}

// ---------- Job feedback: "Hide this job" and "Not interested" ----------
const FEEDBACK_KINDS = new Set(['hidden', 'not_interested']);

export function getFeedback(userId) {
  return db
    .prepare('SELECT * FROM job_feedback WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId)
    .map((r) => ({ jobId: r.job_id, kind: r.kind, title: r.title, company: r.company, tags: JSON.parse(r.tags), at: r.created_at }));
}

export function setFeedback(userId, jobId, { kind, job }) {
  if (!FEEDBACK_KINDS.has(kind)) throw new HttpError(400, 'Unknown feedback type.');
  const count = db.prepare('SELECT COUNT(*) n FROM job_feedback WHERE user_id = ?').get(userId).n;
  if (count >= 2000) db.prepare('DELETE FROM job_feedback WHERE user_id = ? AND created_at = (SELECT MIN(created_at) FROM job_feedback WHERE user_id = ?)').run(userId, userId);
  db.prepare(
    `INSERT INTO job_feedback (user_id, job_id, kind, title, company, tags, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, job_id) DO UPDATE SET kind = excluded.kind, created_at = excluded.created_at`,
  ).run(
    userId,
    String(jobId).slice(0, 200),
    kind,
    String(job?.title || '').slice(0, 200),
    String(job?.company || '').slice(0, 200),
    JSON.stringify((job?.tags || []).slice(0, 12).map((t) => String(t).slice(0, 40))),
    Date.now(),
  );
  return { feedback: getFeedback(userId) };
}

export function clearFeedback(userId, jobId) {
  if (jobId) db.prepare('DELETE FROM job_feedback WHERE user_id = ? AND job_id = ?').run(userId, jobId);
  else db.prepare('DELETE FROM job_feedback WHERE user_id = ?').run(userId);
  return { feedback: getFeedback(userId) };
}

// ---------- Saved Copilot chats ----------
const MAX_CHATS = 50;

export function listChats(userId) {
  return db
    .prepare('SELECT id, title, updated_at, messages FROM chats WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId)
    .map((r) => {
      const messages = JSON.parse(r.messages);
      return { id: r.id, title: r.title, updatedAt: r.updated_at, count: messages.length };
    });
}

export function getChat(userId, id) {
  const row = db.prepare('SELECT * FROM chats WHERE user_id = ? AND id = ?').get(userId, id);
  if (!row) throw new HttpError(404, 'Chat not found.');
  return { id: row.id, title: row.title, updatedAt: row.updated_at, messages: JSON.parse(row.messages) };
}

export function saveChat(userId, id, { title, messages }) {
  id = String(id || '').slice(0, 64);
  if (!/^[\w-]+$/.test(id)) throw new HttpError(400, 'Invalid chat id.');
  if (!Array.isArray(messages)) throw new HttpError(400, 'Invalid chat.');
  const data = JSON.stringify(messages.slice(-100));
  if (data.length > 400_000) throw new HttpError(413, 'This chat is too long to save. Start a new one.');
  const now = Date.now();
  db.prepare(
    `INSERT INTO chats (id, user_id, title, messages, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, id) DO UPDATE SET title = excluded.title, messages = excluded.messages, updated_at = excluded.updated_at`,
  ).run(id, userId, String(title || 'New chat').slice(0, 80), data, now);
  // Keep the newest chats only.
  db.prepare(
    `DELETE FROM chats WHERE user_id = ? AND id NOT IN (SELECT id FROM chats WHERE user_id = ? ORDER BY updated_at DESC LIMIT ${MAX_CHATS})`,
  ).run(userId, userId);
  return { id, updatedAt: now };
}

export function deleteChat(userId, id) {
  db.prepare('DELETE FROM chats WHERE user_id = ? AND id = ?').run(userId, id);
  return { ok: true };
}
