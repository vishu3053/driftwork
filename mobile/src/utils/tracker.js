// Tracker helpers: CSV export and the weekly progress summary.
import { STATUSES } from '../context/AppContext';

const DAY = 86400000;
const day = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : '');
const cell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function trackerToCsv(entries) {
  const label = (key) => STATUSES.find((s) => s.key === key)?.label || key;
  const header = ['Title', 'Company', 'Status', 'Location', 'Salary', 'Saved', 'Applied', 'Follow up', 'Interview', 'Note', 'Timeline', 'Link'];
  const rows = entries.map((e) => [
    e.job.title,
    e.job.company,
    label(e.status),
    e.job.location,
    e.job.salary || '',
    day(e.savedAt),
    day(e.appliedAt),
    day(e.followUpAt),
    e.interviewAt ? new Date(e.interviewAt).toISOString().slice(0, 16).replace('T', ' ') : '',
    e.note || '',
    (e.timeline || []).map((t) => `${day(t.at)}: ${t.text}`).join(' | '),
    e.job.url || '',
  ]);
  // A BOM so Excel opens accented names correctly.
  return `﻿${[header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

/** Counts for the last 7 days, plus what's coming up. */
export function weeklySummary(entries, now = Date.now()) {
  const since = now - 7 * DAY;
  const statusChanges = (to) =>
    entries.filter((e) => (e.timeline || []).some((t) => t.type === 'status' && t.at >= since && t.text.endsWith(to))).length;
  const saved = entries.filter((e) => e.savedAt >= since).length;
  const applied = entries.filter((e) => (e.appliedAt || 0) >= since).length;
  const interviews = statusChanges('Interview');
  const upcoming = entries
    .filter((e) => e.interviewAt && e.interviewAt >= now && e.interviewAt < now + 7 * DAY)
    .sort((a, b) => a.interviewAt - b.interviewAt);
  const followUpsDue = entries.filter((e) => e.followUpAt && e.followUpAt <= now + DAY && !['offer', 'rejected'].includes(e.status));
  return { saved, applied, interviews, upcoming, followUpsDue };
}

export function followUpState(entry, now = Date.now()) {
  if (!entry.followUpAt || ['offer', 'rejected'].includes(entry.status)) return null;
  const days = Math.ceil((entry.followUpAt - now) / DAY);
  if (days < 0) return { tone: 'danger', text: `Follow-up overdue by ${-days} day${days === -1 ? '' : 's'}` };
  if (days === 0) return { tone: 'warning', text: 'Follow up today' };
  return { tone: 'muted', text: `Follow up in ${days} day${days === 1 ? '' : 's'}` };
}
