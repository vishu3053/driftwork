// Job data layer: fetches live remote jobs from the public Remotive API,
// normalizes them into Driftwork's own shape, caches them, and falls back to
// bundled sample data when the network (or the API) is unavailable.
//
// Remotive's API terms: credit Remotive as the source, link back to the
// listing URL, and fetch at most a few times a day. We cache for 6 hours and
// every normalized job carries `source` + `url` so the app can attribute it.

import { readFileSync } from "node:fs";

const seedJobs = JSON.parse(
  readFileSync(new URL("./data/seedJobs.json", import.meta.url), "utf8"),
).map((job) => ({ ...job, source: "Driftwork sample", companyLogo: null }));

const REMOTIVE_URL = "https://remotive.com/api/remote-jobs";
const CACHE_MS = 6 * 60 * 60 * 1000;
const USE_LIVE = process.env.USE_LIVE_JOBS !== "false";

let cache = { jobs: seedJobs, fetchedAt: 0, live: false };

function stripHtml(html = "") {
  return html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|h\d|div)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Best-effort parse of free-text salaries like "$100k - $130k" or "80,000 USD".
function parseSalary(text = "") {
  const nums = [...text.replace(/,/g, "").matchAll(/(\d+(?:\.\d+)?)\s*(k)?/gi)]
    .map(([, n, k]) => Number(n) * (k ? 1000 : 1))
    .filter((n) => n >= 1000);
  if (!nums.length) return { salaryMin: null, salaryMax: null };
  return { salaryMin: Math.min(...nums), salaryMax: Math.max(...nums) };
}

function normalizeRemotive(job) {
  return {
    id: `rm-${job.id}`,
    title: job.title,
    company: job.company_name,
    companyLogo: job.company_logo || null,
    category: job.category,
    jobType: job.job_type || "full_time",
    location: job.candidate_required_location || "Worldwide",
    salary: job.salary || "",
    ...parseSalary(job.salary),
    tags: (job.tags || []).map((t) => String(t).toLowerCase()).slice(0, 8),
    publishedAt: job.publication_date,
    url: job.url,
    description: stripHtml(job.description).slice(0, 6000),
    source: "Remotive",
  };
}

export async function getAllJobs() {
  const fresh = Date.now() - cache.fetchedAt < CACHE_MS;
  if (!USE_LIVE || fresh) return cache;
  try {
    const res = await fetch(REMOTIVE_URL, {
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Remotive responded ${res.status}`);
    const data = await res.json();
    const jobs = (data.jobs || []).map(normalizeRemotive);
    if (!jobs.length) throw new Error("Remotive returned no jobs");
    cache = { jobs, fetchedAt: Date.now(), live: true };
    console.log(`[jobs] loaded ${jobs.length} live jobs from Remotive`);
  } catch (err) {
    console.warn(`[jobs] live fetch failed, using sample data: ${err.message}`);
    // Don't hammer the API: back off for 30 minutes before retrying.
    cache = { jobs: seedJobs, fetchedAt: Date.now() - CACHE_MS + 30 * 60 * 1000, live: false };
  }
  return cache;
}

export async function getJobById(id) {
  const { jobs } = await getAllJobs();
  return jobs.find((j) => j.id === id) || seedJobs.find((j) => j.id === id) || null;
}

/**
 * Filter + search. Every filter is optional.
 * @param {{query?: string, category?: string, jobType?: string, location?: string,
 *          minSalary?: number, limit?: number}} filters
 */
export async function searchJobs(filters = {}) {
  const { jobs } = await getAllJobs();
  const q = (filters.query || "").toLowerCase().trim();
  const terms = q.split(/\s+/).filter(Boolean);

  let results = jobs.filter((job) => {
    if (filters.category && job.category !== filters.category) return false;
    if (filters.jobType && job.jobType !== filters.jobType) return false;
    if (filters.location) {
      const loc = job.location.toLowerCase();
      const wanted = filters.location.toLowerCase();
      if (!loc.includes(wanted) && !loc.includes("worldwide") && !loc.includes("anywhere")) {
        return false;
      }
    }
    if (filters.minSalary && (job.salaryMax || 0) < filters.minSalary) return false;
    if (!terms.length) return true;
    const haystack = `${job.title} ${job.company} ${job.category} ${job.tags.join(" ")} ${job.description}`.toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });

  // Rank: title matches first, then newest.
  results.sort((a, b) => {
    const at = terms.some((t) => a.title.toLowerCase().includes(t)) ? 1 : 0;
    const bt = terms.some((t) => b.title.toLowerCase().includes(t)) ? 1 : 0;
    if (at !== bt) return bt - at;
    return new Date(b.publishedAt) - new Date(a.publishedAt);
  });

  return results.slice(0, filters.limit || 50);
}

export async function getCategories() {
  const { jobs } = await getAllJobs();
  return [...new Set(jobs.map((j) => j.category))].sort();
}

// Aggregate stats the AI agent can use to talk about the market.
export async function getMarketInsights(query = "") {
  const matches = await searchJobs({ query, limit: 500 });
  const tagCounts = {};
  for (const job of matches) for (const t of job.tags) tagCounts[t] = (tagCounts[t] || 0) + 1;
  const salaries = matches.filter((j) => j.salaryMin && j.salaryMax);
  const avg = (arr) => (arr.length ? Math.round(arr.reduce((s, n) => s + n, 0) / arr.length) : null);
  const locations = {};
  for (const job of matches) locations[job.location] = (locations[job.location] || 0) + 1;
  return {
    query,
    totalOpenings: matches.length,
    topSkills: Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([skill, count]) => ({ skill, count })),
    averageSalaryMin: avg(salaries.map((j) => j.salaryMin)),
    averageSalaryMax: avg(salaries.map((j) => j.salaryMax)),
    jobsWithSalaryInfo: salaries.length,
    topLocations: Object.entries(locations).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([location, count]) => ({ location, count })),
  };
}
