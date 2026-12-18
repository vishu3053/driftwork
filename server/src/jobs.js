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
        // `job.source` lets a source show a friendlier label (e.g. "Company site") than its status name.
        const full = { ...job, description: job.description.slice(0, 8000), source: job.source || source.name };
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

// Tech skills found in a posting become tags, so searching by your stack works across every source
// (many boards only tag a job with its department). Ambiguous words ("go", "spring") count only in titles.
const SKILL_PATTERNS = [
  ['javascript', /\bjavascript\b/i], ['typescript', /\btypescript\b/i], ['react', /\breact(\.js|js)?\b(?!\s*native)/i],
  ['react native', /\breact native\b/i], ['next.js', /\bnext\.?js\b/i], ['node.js', /\bnode(\.js|js)?\b/i], ['vue', /\bvue(\.js)?\b/i],
  ['angular', /\bangular\b/i], ['svelte', /\bsvelte\b/i], ['python', /\bpython\b/i], ['django', /\bdjango\b/i], ['fastapi', /\bfastapi\b/i],
  ['java', /\bjava\b(?!script)/i], ['kotlin', /\bkotlin\b/i], ['swift', /\bswift(ui)?\b/i], ['go', /\bgolang\b/i], ['rust', /\brust\b/i],
  ['c#', /(^|\s)c#(\s|,|\.|$)/i], ['.net', /\.net\b/i], ['c++', /\bc\+\+/i], ['php', /\bphp\b/i], ['laravel', /\blaravel\b/i],
  ['ruby', /\bruby\b/i], ['rails', /\brails\b/i], ['elixir', /\belixir\b/i], ['scala', /\bscala\b/i], ['flutter', /\bflutter\b/i],
  ['sql', /\bsql\b/i], ['postgresql', /\bpostgres(ql)?\b/i], ['mysql', /\bmysql\b/i], ['mongodb', /\bmongo(db)?\b/i], ['redis', /\bredis\b/i],
  ['graphql', /\bgraphql\b/i], ['aws', /\baws\b/i], ['gcp', /\bgcp\b|google cloud/i], ['azure', /\bazure\b/i], ['docker', /\bdocker\b/i],
  ['kubernetes', /\bkubernetes\b|\bk8s\b/i], ['terraform', /\bterraform\b/i], ['machine learning', /machine learning/i],
  ['pytorch', /\bpytorch\b/i], ['tensorflow', /\btensorflow\b/i], ['llms', /\bllms?\b/i], ['spark', /\bapache spark\b|\bpyspark\b/i],
  ['figma', /\bfigma\b/i], ['tailwind css', /\btailwind\b/i], ['html', /\bhtml5?\b/i], ['css', /\bcss3?\b/i], ['ios', /\bios\b/i], ['android', /\bandroid\b/i],
];
const TITLE_ONLY = [['go', /\bgo\b/i], ['spring', /\bspring\b/i]];
function withSkillTags(job) {
  const text = `${job.title}\n${String(job.description || '').slice(0, 6000)}`;
  const found = SKILL_PATTERNS.filter(([, re]) => re.test(text)).map(([tag]) => tag);
  for (const [tag, re] of TITLE_ONLY) if (re.test(job.title)) found.push(tag);
  const tags = [...(job.tags || [])];
  for (const tag of found) if (!tags.includes(tag)) tags.push(tag);
  return tags.slice(0, 12);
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
    job.tags = withSkillTags(job);
    const key = dedupeKey(job);
    if (seen.has(key)) continue; // the same job posted on several boards
    seen.add(key);
    jobs.push(job);
  }
  const sources = db.prepare('SELECT name, fetched_at, ok, count, error FROM sources').all();
  memory = jobs.length ? { jobs, live: true, sources } : { jobs: seedJobs, live: false, sources };
}

const refreshListeners = [];
/** Runs fn after each refresh that fetched new data (used for job alerts). */
export const onJobsRefreshed = (fn) => refreshListeners.push(fn);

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
      for (const fn of refreshListeners) Promise.resolve().then(fn).catch((err) => console.warn('[jobs] listener:', err.message));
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
 * @param {{query?: string, category?: string, jobType?: string, location?: string, company?: string,
 *          minSalary?: number, source?: string, sort?: 'relevance'|'date'|'salary', since?: string,
 *          excludeIds?: Set<string>, limit?: number}} filters
 */
export async function searchJobs(filters = {}) {
  const { jobs } = await getAllJobs();
  const terms = (filters.query || '').toLowerCase().split(/\s+/).filter(Boolean);

  const results = jobs.filter((job) => {
    if (filters.category && job.category !== filters.category) return false;
    if (filters.jobType && job.jobType !== filters.jobType) return false;
    if (filters.source && job.source !== filters.source) return false;
    if (filters.company && job.company.toLowerCase() !== filters.company.toLowerCase()) return false;
    if (filters.excludeIds?.has(job.id)) return false;
    if (filters.since && job.publishedAt < filters.since) return false;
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

  if (filters.sort === 'date') {
    results.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  } else if (filters.sort === 'salary') {
    // Highest pay first; jobs without a salary go last, newest first.
    results.sort((a, b) => (b.salaryMax || b.salaryMin || 0) - (a.salaryMax || a.salaryMin || 0) || b.publishedAt.localeCompare(a.publishedAt));
  } else results.sort((a, b) => {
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

/** All of a company's open roles, with a few facts for its page. */
export async function getCompany(name) {
  const jobs = await searchJobs({ company: name, sort: 'date', limit: 200 });
  if (!jobs.length) return null;
  const tagCounts = {};
  for (const job of jobs) for (const t of job.tags) tagCounts[t] = (tagCounts[t] || 0) + 1;
  return {
    name: jobs[0].company,
    logo: jobs.find((j) => j.companyLogo)?.companyLogo || null,
    openRoles: jobs.length,
    categories: [...new Set(jobs.map((j) => j.category))],
    locations: [...new Set(jobs.map((j) => j.location))].slice(0, 6),
    topSkills: Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t]) => t),
    sources: [...new Set(jobs.map((j) => j.source))],
    jobs,
  };
}

// Common skills, used with job tags for "suggestions as you type".
export const COMMON_SKILLS = [
  'JavaScript', 'TypeScript', 'React', 'React Native', 'Next.js', 'Node.js', 'Express', 'Vue', 'Angular', 'Svelte',
  'HTML', 'CSS', 'Tailwind CSS', 'Python', 'Django', 'Flask', 'FastAPI', 'Java', 'Spring', 'Kotlin', 'Swift', 'SwiftUI',
  'Go', 'Rust', 'C#', '.NET', 'C++', 'PHP', 'Laravel', 'Ruby', 'Ruby on Rails', 'Elixir', 'Scala', 'Flutter', 'Dart',
  'SQL', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'GraphQL', 'REST APIs', 'AWS', 'GCP', 'Azure', 'Docker', 'Kubernetes',
  'Terraform', 'CI/CD', 'Linux', 'Git', 'Machine Learning', 'Deep Learning', 'PyTorch', 'TensorFlow', 'LLMs', 'Data Analysis',
  'Pandas', 'Spark', 'Airflow', 'dbt', 'Tableau', 'Power BI', 'Excel', 'Figma', 'UI Design', 'UX Research', 'Product Management',
  'Agile', 'Scrum', 'Jira', 'SEO', 'Content Writing', 'Copywriting', 'Social Media', 'Marketing', 'Sales', 'Customer Support',
  'Project Management', 'Communication', 'Leadership', 'Testing', 'Jest', 'Cypress', 'Playwright', 'Security', 'Blockchain',
];

/** Skill suggestions for a prefix: common skills plus tags that appear on live jobs, most frequent first. */
export async function suggestSkills(prefix = '', limit = 8) {
  const q = prefix.trim().toLowerCase();
  if (!q) return [];
  const { jobs } = await getAllJobs();
  const counts = new Map();
  for (const job of jobs) {
    for (const tag of job.tags) {
      const key = tag.toLowerCase();
      const cur = counts.get(key) || { label: tag, count: 0 };
      cur.count++;
      counts.set(key, cur);
    }
  }
  for (const skill of COMMON_SKILLS) {
    const key = skill.toLowerCase();
    const cur = counts.get(key) || { label: skill, count: 0 };
    cur.label = skill; // prefer the nicely cased name
    cur.count += 5;
    counts.set(key, cur);
  }
  return [...counts.entries()]
    .filter(([key]) => key.startsWith(q) || key.split(/[\s./-]+/).some((w) => w.startsWith(q)))
    .sort((a, b) => Number(b[0].startsWith(q)) - Number(a[0].startsWith(q)) || b[1].count - a[1].count)
    .slice(0, limit)
    .map(([, v]) => v.label);
}
