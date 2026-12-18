// Free fallbacks used when Claude isn't available (no credentials, or they were rejected).
// They need no API calls, so the app keeps working at zero cost:
//   - keywordMatch: scores jobs against the profile with simple, explainable rules
//   - offlineCopilot: turns the question into a job search and lists the results
import { searchJobs } from "../jobs.js";

const SENIOR_TITLE = /\b(senior|sr\.?|lead|staff|principal|head|director|architect|manager|vp)\b/i;
const JUNIOR_TITLE = /\b(junior|jr\.?|intern|internship|entry|graduate|trainee|associate|apprentice)\b/i;
const LEVEL_RANK = { Student: 0, Junior: 1, "Mid-level": 2, Senior: 3, Lead: 4 };
const GLOBAL_LOCATION = /worldwide|anywhere|global|remote/i;

const norm = (s) => String(s || "").toLowerCase();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Whole-word match, so "go" doesn't match "google" (handles skills like "c++" and "node.js").
const mentions = (text, term) => new RegExp(`(^|[^a-z0-9+#.])${escapeRe(term)}($|[^a-z0-9+#])`, "i").test(text);
// Canonical skill name, so "Node.js" = "nodejs" = "node" and "golang" = "go".
const ALIASES = { golang: "go", js: "javascript", ts: "typescript", k8s: "kubernetes", postgres: "postgresql" };
const canon = (s) => {
  const c = norm(s).replace(/[^a-z0-9+#]/g, "").replace(/js$/, "") || norm(s);
  return ALIASES[c] || c;
};

/** First number in a salary goal like "$50k – $70k" or "60000", in USD per year. */
function salaryGoal(text) {
  const m = norm(text).replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(k)?/);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] ? 1000 : 1);
  return n >= 1000 ? n : null;
}

function jobLevel(title) {
  if (JUNIOR_TITLE.test(title)) return 1;
  if (SENIOR_TITLE.test(title)) return 3.5;
  return 2;
}

/** Same shape as the AI matcher: { jobId, score, verdict, reasons, missingSkills }. */
/**
 * @param {object[]} notInterested  jobs the user marked "Not interested" ({ title, tags }):
 *   postings that look like them score lower.
 */
export function keywordMatch(profile = {}, jobs = [], notInterested = []) {
  const dislikedTitles = notInterested.map((f) => norm(f.title).split(/\s+/).filter((w) => w.length > 3));
  const skills = [...new Set((profile.skills || []).map(norm).filter(Boolean))];
  const level = LEVEL_RANK[profile.experienceLevel];
  const wantedPlace = norm(profile.preferredLocation).split(/[,(/]/)[0].trim();
  const goal = salaryGoal(profile.desiredSalary);

  return jobs.map((job) => {
    const text = norm(`${job.title} ${job.tags.join(" ")} ${job.description}`);
    const titleAndTags = norm(`${job.title} ${job.tags.join(" ")}`);
    const reasons = [];

    // Skills: 60 points, based on how many of the user's skills the posting mentions.
    // Very short skills ("go", "r", "c") only count in the title and tags, where they're unambiguous.
    const matched = skills.filter((s) => mentions(s.length <= 2 ? titleAndTags : text, s) || job.tags.some((t) => canon(t) === canon(s)));
    const skillScore = skills.length ? Math.min(1, matched.length / Math.min(skills.length, 5)) * 60 : 30;
    if (matched.length) reasons.push(`Mentions your skills: ${matched.slice(0, 4).join(", ")}`);
    else if (skills.length) reasons.push("None of your listed skills appear in the posting");

    // Seniority: 20 points.
    let levelScore = 12;
    if (level !== undefined) {
      const gap = jobLevel(job.title) - level;
      levelScore = gap <= 0.5 && gap >= -1.5 ? 20 : gap <= 1.5 && gap > 0.5 ? 10 : gap > 1.5 ? 2 : 14;
      if (gap > 1.5) reasons.push("The title suggests more seniority than your level");
      else if (gap <= 0.5 && gap >= -1.5) reasons.push("Seniority looks like a fit");
    }

    // Location: 10 points.
    const loc = norm(job.location);
    let locScore = 5;
    if (GLOBAL_LOCATION.test(loc) && !/\b(us|usa|united states|uk|europe|eu|canada)\b/.test(loc)) locScore = 10;
    if (wantedPlace && loc.includes(wantedPlace)) {
      locScore = 10;
      reasons.push(`Open to ${profile.preferredLocation}`);
    }

    // Salary: 10 points.
    let salaryScore = 5;
    if (goal && job.salaryMax) {
      salaryScore = job.salaryMax >= goal ? 10 : 0;
      if (job.salaryMax < goal) reasons.push("Pays below your salary goal");
    }

    // Visa: postings that say they can't sponsor don't fit someone who needs sponsorship.
    let penalty = 0;
    if (profile.needsVisaSponsorship && /\b(no|not|unable to|cannot|can't) (offer |provide )?(visa )?sponsor/.test(text)) {
      penalty += 25;
      reasons.unshift("Says it can't sponsor visas");
    }
    // Not interested: titles that share most words with jobs the user dismissed.
    const titleWords = new Set(norm(job.title).split(/\s+/));
    if (dislikedTitles.some((words) => words.length && words.filter((w) => titleWords.has(w)).length / words.length >= 0.6)) {
      penalty += 20;
      reasons.push("Similar to a job you marked as not interested");
    }

    const score = Math.round(Math.max(0, Math.min(100, skillScore + levelScore + locScore + salaryScore - penalty)));
    const verdict = score >= 75 ? "strong" : score >= 55 ? "good" : score >= 35 ? "stretch" : "weak";
    const have = new Set(skills.map(canon));
    const missingSkills = job.tags.filter((t) => t && !have.has(canon(t)) && !skills.some((s) => mentions(norm(t), s))).slice(0, 4);
    return { jobId: job.id, score, verdict, reasons: reasons.slice(0, 3), missingSkills };
  });
}

const STOPWORDS = new Set(
  ("a an and are as at be best can could do does find for from get give good how i im i'm in is it jobs job me my need of on or please " +
    "role roles show some that the there these this to want what which with would you your remote work should expect much many about " +
    "tell know more make earn salary salaries pay paid now right new latest top help list any looking open opening openings position positions").split(" "),
);

/** Copilot without AI: searches jobs for the words in the question. */
export async function offlineCopilot({ history, reason = "offline" }) {
  const question = String(history?.[history.length - 1]?.content || "");
  const words = norm(question)
    .replace(/[^a-z0-9+#.\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w));

  // Whole-word search (so "react" doesn't match "proactive"), all keywords first, then the longest single word.
  const find = async (terms) => {
    const candidates = await searchJobs({ query: terms.join(" "), limit: 60 });
    const hits = candidates.filter((j) => terms.every((t) => mentions(norm(`${j.title} ${j.tags.join(" ")} ${j.description}`), t)));
    // Jobs with the words in their title or tags first; a mention deep in a description ranks lower.
    const strength = (j) => terms.filter((t) => mentions(norm(`${j.title} ${j.tags.join(" ")}`), t)).length;
    return hits.map((j, i) => ({ j, i, s: strength(j) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.j).slice(0, 5);
  };
  let jobs = words.length ? await find(words) : [];
  let used = words.join(" ");
  if (!jobs.length) {
    used = "";
    for (const w of [...words].sort((a, b) => b.length - a.length)) {
      jobs = await find([w]);
      if (jobs.length) {
        used = w;
        break;
      }
    }
  }
  if (!jobs.length) jobs = await searchJobs({ limit: 5 });

  const list = jobs.map((j, i) => `${i + 1}. ${j.title} at ${j.company} (${j.location}${j.salary ? `, ${j.salary}` : ""})`).join("\n");
  const why = reason === "daily_limit"
    ? "You've used today's AI requests, so this is a plain keyword search."
    : "AI is offline on this server, so I can't reason about your question.";
  const intro = used && jobs.length ? `${why} Here are the best keyword matches for "${used}":` : `${why} Here are the newest remote jobs:`;
  const outro = reason === "daily_limit"
    ? "Tap a job to open it. Full Copilot answers come back when your AI requests reset at midnight UTC."
    : "Tap a job to open it. Full Copilot answers come back once AI is set up on the server.";
  return {
    reply: `${intro}\n\n${list}\n\n${outro}`,
    steps: [{ tool: "search_jobs", input: { query: used }, summary: `Keyword search found ${jobs.length} job${jobs.length === 1 ? "" : "s"}`, error: false }],
    jobs,
    actions: [],
    sources: { jobs: jobs.map((j) => ({ id: j.id, title: j.title, company: j.company, source: j.source, read: false })), market: [] },
    offline: true,
  };
}
