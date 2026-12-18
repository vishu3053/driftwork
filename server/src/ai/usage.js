// Daily AI limit per user, so the free tier (or a paid budget) can't be used up by one person.
// Only real AI calls count; the free offline fallbacks don't.
import { db } from '../db.js';
import { AIError } from './errors.js';

export const DAILY_LIMIT = Math.max(1, Number(process.env.AI_DAILY_LIMIT) || 40);
const today = () => new Date().toISOString().slice(0, 10);

function resetsAt() {
  const d = new Date();
  d.setUTCHours(24, 0, 0, 0);
  return d.toISOString();
}

export function getUsage(userId) {
  const row = db.prepare('SELECT count FROM ai_usage WHERE user_id = ? AND day = ?').get(userId, today());
  const used = row?.count || 0;
  return { used, limit: DAILY_LIMIT, remaining: Math.max(0, DAILY_LIMIT - used), resetsAt: resetsAt() };
}

export const limitReached = (userId) => getUsage(userId).remaining <= 0;

export function dailyLimitError() {
  return new AIError(
    `You've used all ${DAILY_LIMIT} AI requests for today. They reset at midnight UTC. Matching and the Copilot keep working with free keyword search until then.`,
    429,
    'daily_limit',
  );
}

/** Counts one AI request. Call it only after the provider answered. */
export function recordUsage(userId) {
  db.prepare(
    `INSERT INTO ai_usage (user_id, day, count) VALUES (?, ?, 1)
     ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1`,
  ).run(userId, today());
  // Old days aren't needed.
  db.prepare("DELETE FROM ai_usage WHERE day < date('now', '-7 day')").run();
  return getUsage(userId);
}
