// Accounts + sessions.
// - Passwords: salted scrypt hash (Node's crypto), compared in constant time.
// - Sessions: signed JWTs (30 days). The app keeps the token in secure storage.
//   Each token carries the user's token_version; a password reset bumps it, which signs out old sessions.
// - Password reset, email verification and email change: 6-digit codes emailed to the user
//   (stored hashed, 15 minutes, 5 tries, one active code per purpose).
// - Social sign-in (Google, Apple): see social.js; those accounts may have no password.
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';
import { db, transaction } from './db.js';
import { sendMail } from './mailer.js';

const scryptAsync = promisify(scrypt);
const SECRET_FILE = fileURLToPath(new URL('../data/jwt-secret', import.meta.url));

// Use JWT_SECRET from .env in production. For local dev, generate one once and
// keep it in data/ (gitignored) so sessions survive restarts.
function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (existsSync(SECRET_FILE)) return readFileSync(SECRET_FILE, 'utf8').trim();
  const secret = randomBytes(48).toString('hex');
  writeFileSync(SECRET_FILE, secret, { mode: 0o600 });
  return secret;
}
const JWT_SECRET = loadSecret();
const TOKEN_TTL = '30d';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [, saltHex, keyHex] = stored.split('$');
  const key = await scryptAsync(password, Buffer.from(saltHex, 'hex'), 64);
  const expected = Buffer.from(keyHex, 'hex');
  return expected.length === key.length && timingSafeEqual(expected, key);
}

export const publicUser = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  emailVerified: Boolean(row.email_verified),
  hasPassword: row.password_hash !== NO_PASSWORD,
  createdAt: row.created_at,
});
// Accounts created with Google or Apple start without a password.
export const NO_PASSWORD = '!';
export const signToken = (user) => jwt.sign({ sub: String(user.id), v: user.token_version ?? 0 }, JWT_SECRET, { expiresIn: TOKEN_TTL });

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function signup({ name, email, password }) {
  name = String(name || '').trim();
  email = String(email || '').trim().toLowerCase();
  password = String(password || '');
  if (name.length < 2) throw new HttpError(400, 'Please enter your name.');
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Please enter a valid email address.');
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters.');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
    throw new HttpError(409, 'An account with this email already exists. Try logging in.');
  }
  const hash = await hashPassword(password);
  const result = db
    .prepare('INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)')
    .run(email, name, hash, Date.now());
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
  // The account works right away; the app asks the user to confirm the email with this code.
  await sendEmailCode(user, 'verify', user.email).catch((err) => console.error('[mail] Verification email failed:', err.message));
  return { token: signToken(user), user: publicUser(user) };
}

export async function login({ email, password }) {
  email = String(email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  // Same message for unknown email and wrong password, so emails can't be probed.
  if (!user || user.password_hash === NO_PASSWORD || !(await verifyPassword(String(password || ''), user.password_hash))) {
    throw new HttpError(401, 'Incorrect email or password.');
  }
  return { token: signToken(user), user: publicUser(user) };
}

/** Express middleware: requires a valid Bearer token, sets req.user. */
export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please sign in to use this feature.' });
  try {
    const { sub, v = 0 } = jwt.verify(token, JWT_SECRET);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(sub));
    if (!user) return res.status(401).json({ error: 'Your account no longer exists.' });
    if ((user.token_version ?? 0) !== v) {
      return res.status(401).json({ error: 'Your password was changed. Please sign in again.' });
    }
    req.user = publicUser(user);
    next();
  } catch {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
}

const RESET_TTL_MS = 15 * 60 * 1000;
const RESET_MAX_ATTEMPTS = 5;
const RESET_RESEND_MS = 60 * 1000;
const hashCode = (userId, code) => createHash('sha256').update(`${userId}:${code}:${JWT_SECRET}`).digest('hex');
const RESET_SENT = {
  ok: true,
  message: 'If an account exists for that email, we sent a 6-digit code to it. It expires in 15 minutes.',
};

/** Step 1: email a reset code. Always answers the same way, so it can't reveal which emails have accounts. */
export async function requestPasswordReset({ email }) {
  email = String(email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Please enter a valid email address.');
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) return RESET_SENT;

  const existing = db.prepare('SELECT created_at FROM password_resets WHERE user_id = ?').get(user.id);
  if (existing && Date.now() - existing.created_at < RESET_RESEND_MS) return RESET_SENT; // resend cooldown

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const now = Date.now();
  db.prepare(
    `INSERT INTO password_resets (user_id, code_hash, expires_at, attempts, created_at) VALUES (?, ?, ?, 0, ?)
     ON CONFLICT(user_id) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at,
       attempts = 0, created_at = excluded.created_at`,
  ).run(user.id, hashCode(user.id, code), now + RESET_TTL_MS, now);

  try {
    await sendMail({
      to: user.email,
      subject: `${code} is your Driftwork reset code`,
      text: `Hi ${user.name},\n\nYour Driftwork password reset code is: ${code}\n\nIt expires in 15 minutes. If you didn't ask to reset your password, you can ignore this email.`,
      html: `<p>Hi ${escapeHtml(user.name)},</p><p>Your Driftwork password reset code is:</p><p style="font-size:28px;font-weight:800;letter-spacing:6px">${code}</p><p>It expires in 15 minutes. If you didn't ask to reset your password, you can ignore this email.</p>`,
    });
  } catch (err) {
    console.error('[mail] Could not send reset code:', err.message);
    db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(user.id);
    throw new HttpError(502, "We couldn't send the email right now. Please try again in a few minutes.");
  }
  return RESET_SENT;
}

/** Step 2: check the code, set the new password, sign out other sessions, and sign this device in. */
export async function resetPassword({ email, code, password }) {
  email = String(email || '').trim().toLowerCase();
  code = String(code || '').replace(/\D/g, '');
  password = String(password || '');
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters.');
  const invalid = new HttpError(400, 'That code is incorrect or has expired. Request a new one.');

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  const reset = user && db.prepare('SELECT * FROM password_resets WHERE user_id = ?').get(user.id);
  if (!reset || reset.expires_at < Date.now() || reset.attempts >= RESET_MAX_ATTEMPTS) {
    if (reset) db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(user.id);
    throw invalid;
  }
  const expected = Buffer.from(reset.code_hash, 'hex');
  const actual = Buffer.from(hashCode(user.id, code), 'hex');
  if (code.length !== 6 || !timingSafeEqual(expected, actual)) {
    db.prepare('UPDATE password_resets SET attempts = attempts + 1 WHERE user_id = ?').run(user.id);
    const left = RESET_MAX_ATTEMPTS - reset.attempts - 1;
    throw new HttpError(400, left > 0 ? `That code is incorrect. ${left} ${left === 1 ? 'try' : 'tries'} left.` : invalid.message);
  }

  const hash = await hashPassword(password);
  transaction(() => {
    db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1, email_verified = 1 WHERE id = ?').run(hash, user.id); // the code proved they own the email
    db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(user.id);
  });
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  return { token: signToken(updated), user: publicUser(updated) };
}

// ---------- Email codes: verify the address, change the address ----------
const CODE_PURPOSES = {
  verify: { subject: 'confirm your email', line: 'Your Driftwork email verification code is:' },
  change_email: { subject: 'confirm your new email', line: 'Use this code to confirm your new Driftwork email address:' },
};
const codeHash = (userId, purpose, code) => createHash('sha256').update(`${userId}:${purpose}:${code}:${JWT_SECRET}`).digest('hex');

async function sendEmailCode(user, purpose, toEmail) {
  const existing = db.prepare('SELECT created_at, new_email FROM email_codes WHERE user_id = ? AND purpose = ?').get(user.id, purpose);
  if (existing && existing.new_email === toEmail && Date.now() - existing.created_at < RESET_RESEND_MS) {
    throw new HttpError(429, 'We just sent a code. Please wait a minute before asking for another.');
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const now = Date.now();
  db.prepare(
    `INSERT INTO email_codes (user_id, purpose, code_hash, new_email, expires_at, attempts, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)
     ON CONFLICT(user_id, purpose) DO UPDATE SET code_hash = excluded.code_hash, new_email = excluded.new_email,
       expires_at = excluded.expires_at, attempts = 0, created_at = excluded.created_at`,
  ).run(user.id, purpose, codeHash(user.id, purpose, code), toEmail, now + RESET_TTL_MS, now);
  const { subject, line } = CODE_PURPOSES[purpose];
  try {
    await sendMail({
      to: toEmail,
      subject: `${code} – ${subject}`,
      text: `Hi ${user.name},\n\n${line} ${code}\n\nIt expires in 15 minutes. If this wasn't you, you can ignore this email.`,
      html: `<p>Hi ${escapeHtml(user.name)},</p><p>${line}</p><p style="font-size:28px;font-weight:800;letter-spacing:6px">${code}</p><p>It expires in 15 minutes. If this wasn't you, you can ignore this email.</p>`,
    });
  } catch (err) {
    db.prepare('DELETE FROM email_codes WHERE user_id = ? AND purpose = ?').run(user.id, purpose);
    throw new HttpError(502, "We couldn't send the email right now. Please try again in a few minutes.");
  }
}

/** Checks a code; on success deletes it and returns the row. */
function consumeEmailCode(userId, purpose, code) {
  code = String(code || '').replace(/\D/g, '');
  const invalid = new HttpError(400, 'That code is incorrect or has expired. Request a new one.');
  const row = db.prepare('SELECT * FROM email_codes WHERE user_id = ? AND purpose = ?').get(userId, purpose);
  if (!row || row.expires_at < Date.now() || row.attempts >= RESET_MAX_ATTEMPTS) {
    if (row) db.prepare('DELETE FROM email_codes WHERE user_id = ? AND purpose = ?').run(userId, purpose);
    throw invalid;
  }
  const ok = code.length === 6 && timingSafeEqual(Buffer.from(row.code_hash, 'hex'), Buffer.from(codeHash(userId, purpose, code), 'hex'));
  if (!ok) {
    db.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE user_id = ? AND purpose = ?').run(userId, purpose);
    const left = RESET_MAX_ATTEMPTS - row.attempts - 1;
    throw new HttpError(400, left > 0 ? `That code is incorrect. ${left} ${left === 1 ? 'try' : 'tries'} left.` : invalid.message);
  }
  db.prepare('DELETE FROM email_codes WHERE user_id = ? AND purpose = ?').run(userId, purpose);
  return row;
}

const getUser = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);

export async function resendVerification(userId) {
  const user = getUser(userId);
  if (user.email_verified) return { ok: true, user: publicUser(user) };
  await sendEmailCode(user, 'verify', user.email);
  return { ok: true, message: `We sent a 6-digit code to ${user.email}.` };
}

export function verifyEmail(userId, { code }) {
  consumeEmailCode(userId, 'verify', code);
  db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(userId);
  return { user: publicUser(getUser(userId)) };
}

/** Change (or, for Google/Apple accounts, set) the password. Signs out every other session. */
export async function changePassword(userId, { currentPassword, newPassword }) {
  const user = getUser(userId);
  newPassword = String(newPassword || '');
  if (user.password_hash !== NO_PASSWORD && !(await verifyPassword(String(currentPassword || ''), user.password_hash))) {
    throw new HttpError(400, 'Your current password is incorrect.');
  }
  if (newPassword.length < 8) throw new HttpError(400, 'New password must be at least 8 characters.');
  db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?').run(await hashPassword(newPassword), userId);
  const updated = getUser(userId);
  return { token: signToken(updated), user: publicUser(updated) };
}

/** Step 1 of an email change: confirm the password, then send a code to the new address. */
export async function requestEmailChange(userId, { newEmail, password }) {
  const user = getUser(userId);
  newEmail = String(newEmail || '').trim().toLowerCase();
  if (!EMAIL_RE.test(newEmail)) throw new HttpError(400, 'Please enter a valid email address.');
  if (newEmail === user.email) throw new HttpError(400, 'That is already your email address.');
  if (user.password_hash !== NO_PASSWORD && !(await verifyPassword(String(password || ''), user.password_hash))) {
    throw new HttpError(400, 'Your password is incorrect.');
  }
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(newEmail)) {
    throw new HttpError(409, 'Another account already uses that email.');
  }
  await sendEmailCode(user, 'change_email', newEmail);
  return { ok: true, message: `We sent a 6-digit code to ${newEmail}.` };
}

/** Step 2: the code proves the user owns the new address. */
export function confirmEmailChange(userId, { code }) {
  const row = consumeEmailCode(userId, 'change_email', code);
  if (db.prepare('SELECT 1 FROM users WHERE email = ? AND id != ?').get(row.new_email, userId)) {
    throw new HttpError(409, 'Another account already uses that email.');
  }
  db.prepare('UPDATE users SET email = ?, email_verified = 1 WHERE id = ?').run(row.new_email, userId);
  return { user: publicUser(getUser(userId)) };
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function deleteUser(userId) {
  db.prepare('DELETE FROM users WHERE id = ?').run(userId); // profiles + tracker cascade
}
