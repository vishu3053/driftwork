// SQLite database (Node's built-in `node:sqlite`, so there's nothing to install or host).
// The file lives in server/data/driftwork.db and is created on first run.
//
// Tables:
//   users     – accounts (password stored as a salted scrypt hash, never plain text)
//   password_resets – short-lived reset codes (hashed)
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
