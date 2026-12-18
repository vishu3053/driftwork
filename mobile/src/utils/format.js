export const JOB_TYPES = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
  freelance: 'Freelance',
  internship: 'Internship',
  other: 'Other',
};

export function jobTypeLabel(type) {
  return JOB_TYPES[type] || 'Other';
}

export function timeAgo(dateString) {
  if (!dateString) return '';
  const diff = Date.now() - new Date(dateString).getTime();
  const days = Math.floor(diff / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return '1 day ago';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return months === 1 ? '1 month ago' : `${months} months ago`;
}

export function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

// Deterministic pastel colour per company for the logo placeholder.
export function colorFor(name = '') {
  const palette = ['#6366F1', '#14B8A6', '#F59E0B', '#EC4899', '#0EA5E9', '#8B5CF6', '#10B981', '#F97316'];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return palette[hash % palette.length];
}

export function scoreColor(score, theme) {
  if (score >= 75) return theme.success;
  if (score >= 50) return theme.accent;
  if (score >= 30) return theme.warning;
  return theme.danger;
}
