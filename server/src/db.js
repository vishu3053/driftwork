// SQLite database (Node's built-in `node:sqlite`, so there's nothing to install or host).
// The file lives in server/data/driftwork.db and is created on first run.
//
// Tables:
//   users     – accounts (password stored as a salted scrypt hash, never plain text)
//   password_resets, email_codes – short-lived emailed codes (hashed)
//   identities – Google / Apple sign-ins linked to users
//   job_feedback – hidden and not-interested jobs
//   saved_searches, push_tokens – job alerts
//   chats     – saved Copilot conversations
//   ai_usage  – AI requests per user per day (daily limit)
//   profiles  – each user's career profile (JSON)
//   tracker   – each user's saved jobs + application status
//   jobs      – cached job listings from all sources, so restarts don't re-hit the APIs
//   sources   – when each job source was last fetched
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DATA_DIR = fileURLToPath(new URL('../data/', import.meta.url));
mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(`${DATA_DIR}driftwork.db`);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at    INTEGER NOT NULL
  );

  -- One active reset code per user: stored as a hash, expires after 15 minutes, 5 tries.
  CREATE TABLE IF NOT EXISTS password_resets (
    user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    code_hash  TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts   INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  -- Emailed codes for verifying an address or changing it (one active code per purpose).
  CREATE TABLE IF NOT EXISTS email_codes (
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose    TEXT NOT NULL,
    code_hash  TEXT NOT NULL,
    new_email  TEXT,
    expires_at INTEGER NOT NULL,
    attempts   INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, purpose)
  );

  -- Google / Apple accounts linked to a user.
  CREATE TABLE IF NOT EXISTS identities (
    provider   TEXT NOT NULL,
    subject    TEXT NOT NULL,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (provider, subject)
  );

  -- "Hide" and "Not interested" on jobs; not-interested jobs steer matching away from similar ones.
  CREATE TABLE IF NOT EXISTS job_feedback (
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_id     TEXT NOT NULL,
    kind       TEXT NOT NULL,
    title      TEXT NOT NULL,
    company    TEXT NOT NULL,
    tags       TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, job_id)
  );

  -- Saved searches; new matching jobs trigger alerts.
  CREATE TABLE IF NOT EXISTS saved_searches (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    filters      TEXT NOT NULL,
    notify       INTEGER NOT NULL DEFAULT 1,
    seen_ids     TEXT NOT NULL DEFAULT '[]',
    last_checked INTEGER NOT NULL,
    created_at   INTEGER NOT NULL
  );

  -- Expo push tokens for alerts.
  CREATE TABLE IF NOT EXISTS push_tokens (
    token      TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform   TEXT,
    created_at INTEGER NOT NULL
  );

  -- Copilot conversations.
  CREATE TABLE IF NOT EXISTS chats (
    id         TEXT NOT NULL,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    messages   TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, id)
  );

  -- AI requests per user per day (UTC), for the daily limit.
  CREATE TABLE IF NOT EXISTS ai_usage (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day     TEXT NOT NULL,
    count   INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, day)
  );

  CREATE TABLE IF NOT EXISTS profiles (
    user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    data       TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tracker (
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_id     TEXT NOT NULL,
    job        TEXT NOT NULL,
    status     TEXT NOT NULL DEFAULT 'saved',
    note       TEXT NOT NULL DEFAULT '',
    saved_at   INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, job_id)
  );

  CREATE TABLE IF NOT EXISTS jobs (
    id           TEXT PRIMARY KEY,
    source       TEXT NOT NULL,
    data         TEXT NOT NULL,
    published_at TEXT,
    fetched_at   INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS jobs_source ON jobs(source);

  CREATE TABLE IF NOT EXISTS sources (
    name       TEXT PRIMARY KEY,
    fetched_at INTEGER NOT NULL,
    ok         INTEGER NOT NULL,
    count      INTEGER NOT NULL,
    error      TEXT
  );
`);

/** Runs fn inside a transaction. */
export function transaction(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// Migration: token_version lets a password reset sign out every existing session.
if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'token_version')) {
  db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0');
}

// Migration: email verification flag.
if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'email_verified')) {
  db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
}

// Migration: per-application extras (notes timeline, follow-up reminder, interview date).
if (!db.prepare('PRAGMA table_info(tracker)').all().some((c) => c.name === 'extra')) {
  db.exec("ALTER TABLE tracker ADD COLUMN extra TEXT NOT NULL DEFAULT '{}'");
}
