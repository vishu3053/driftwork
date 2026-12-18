// Free fallbacks used when AI isn't available (no credentials, they were rejected, or today's limit is used up).
// They need no API calls, so the app keeps working at zero cost:
//   - keywordMatch: scores jobs against the profile with simple, explainable rules
//   - offlineCopilot: a ranked keyword search over the live jobs
//   - offlineTailor / offlineInterview: templates filled from the user's profile and the posting
import { searchJobs, getAllJobs, COMMON_SKILLS } from "../jobs.js";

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
    "tell know more make earn salary salaries pay paid now right new latest top help list any looking open opening openings position positions " +
    "provide related relating regarding around based suggest recommend offer offers like using use used wanted interested apply applying " +
    "hiring hire career careers opportunity opportunities vacancy vacancies us something kind type types also just really very good great " +
    "fit fits fitting match matches matching suitable profile skills skill experience where who whom whose will shall may might must").split(" "),
);
const JUNIOR_ASK = /\b(junior|jr|entry|entry-level|graduate|grad|intern|internship|fresher|beginner|student|trainee)\b/i;
const SENIOR_ASK = /\b(senior|sr|lead|staff|principal)\b/i;
const SALARY_ASK = /\b(salary|salaries|pay|paid|earn|compensation|expect)\b/i;

/** Skill/tech vocabulary: common skills plus every tag on live jobs (lowercased). */
function vocabulary(jobs) {
  const v = new Set(COMMON_SKILLS.map(norm));
  for (const j of jobs) for (const t of j.tags) if (t && t.length > 1) v.add(norm(t));
  return v;
}

/**
 * Turns a question into search terms: known skills/tech ("react native", "node.js") are strong terms,
 * other meaningful words ("designer", "india") are weak ones, filler words are dropped.
 */
function parseQuestion(question, vocab) {
  let text = ` ${norm(question).replace(/[^a-z0-9+#.\s-]/g, " ").replace(/\s+/g, " ")} `;
  const strong = [];
  // Multi-word skills first, longest first, so "react native" wins over "react".
  for (const term of [...vocab].filter((t) => t.includes(" ")).sort((a, b) => b.length - a.length)) {
    if (mentions(text, term)) {
      strong.push(term);
      text = text.replace(new RegExp(escapeRe(term), "gi"), " ");
    }
  }
  const words = text.split(/\s+/).map((w) => w.replace(/^[.-]+|[.-]+$/g, "")).filter((w) => w.length > 1 && !STOPWORDS.has(w));
  const weak = [];
  for (const w of words) {
    if (JUNIOR_ASK.test(w) || SENIOR_ASK.test(w) || /^\d+$/.test(w)) continue;
    const known = vocab.has(w) || [...vocab].some((v) => !v.includes(" ") && canon(v) === canon(w));
    (known ? strong : weak).push(w);
  }
  return { strong: [...new Set(strong)], weak: [...new Set(weak)] };
}

/** Ranks jobs for the question: title and tag matches count most, then fit with the user's profile. */
export function rankJobsForQuestion(question, jobs, profile = {}) {
  const vocab = vocabulary(jobs);
  const { strong, weak } = parseQuestion(question, vocab);
  const wantJunior = JUNIOR_ASK.test(question);
  const wantSenior = SENIOR_ASK.test(question);
  const fit = new Map(keywordMatch(profile, jobs).map((m) => [m.jobId, m.score]));
  // "react native" with no exact hits still credits "react" a little.
  const parts = [...new Set(strong.filter((t) => t.includes(" ")).flatMap((t) => t.split(" ")).filter((w) => w.length > 2 && !STOPWORDS.has(w)))];
  const scored = jobs.map((j) => {
    const title = norm(j.title);
    const tags = norm(`${j.tags.join(" | ")} | ${j.category || ""}`);
    const desc = norm(j.description);
    const loc = norm(j.location);
    let score = 0;
    let strongHits = 0;
    const why = [];
    const hit = (text, w) => mentions(text, w) || (stem(w) !== w && new RegExp(`\\b${escapeRe(stem(w))}`, "i").test(text));
    for (const t of strong) {
      const inTitle = mentions(title, t);
      const inTags = j.tags.some((x) => canon(x) === canon(t)) || mentions(tags, t);
      if (inTitle) score += 8;
      if (inTags) score += 6;
      if (inTitle || inTags) {
        strongHits++;
        why.push(t);
      } else if (mentions(desc, t)) score += 1.5;
    }
    for (const w of parts) {
      if (mentions(title, w)) score += 3;
      else if (mentions(tags, w)) score += 2;
    }
    for (const w of weak) {
      if (hit(title, w)) score += 4;
      else if (hit(tags, w)) score += 3;
      else if (mentions(loc, w)) score += 4;
      else if (hit(desc, w)) score += 0.5;
    }
    const termScore = score;
    const level = jobLevel(j.title);
    if (wantJunior) score += level <= 1 ? 5 : level >= 3 ? -6 : 0;
    if (wantSenior) score += level >= 3 ? 4 : -2;
    // Profile fit breaks ties: up to 5 points.
    score += (fit.get(j.id) || 0) / 20;
    return { j, score, termScore, strongHits, why: why.map(pretty), fit: fit.get(j.id) || 0 };
  });
  // Asked about a skill? Only jobs that list it in the title or tags count as real matches.
  const pool = strong.length && scored.some((x) => x.strongHits) ? scored.filter((x) => x.strongHits) : scored;
  pool.sort((a, b) => b.score - a.score || new Date(b.j.publishedAt) - new Date(a.j.publishedAt));
  // Only jobs that matched the words in the question (a junior/profile bonus alone doesn't count).
  const relevant = strong.length || weak.length ? pool.filter((x) => x.termScore >= 2) : pool;
  const exact = !strong.length || scored.some((x) => x.strongHits);
  return { ranked: relevant, terms: [...strong, ...weak], strong, exact };
}

const stem = (w) => (w.length > 5 ? w.replace(/(ers|er|ing|ment|s)$/, "") : w);
const GENERIC_TAGS = new Set(["programming", "software development", "software engineering", "engineering", "development", "remote", "full-time", "full time", "part-time", "contract", "senior", "junior", "tech", "technology", "it", "other", "dev", "developer", "engineer"]);
const pretty = (s) => COMMON_SKILLS.find((k) => canon(k) === canon(s)) || s;
const money = (n) => `$${Math.round(n / 1000)}k`;

/** Copilot without AI: a ranked keyword search over the live jobs, explained. */
export async function offlineCopilot({ history, profile = {}, reason = "offline" }) {
  const question = String(history?.[history.length - 1]?.content || "");
  const { jobs: all } = await getAllJobs();
  const { ranked, terms, strong, exact } = rankJobsForQuestion(question, all, profile);
  let jobs = ranked.slice(0, 5).map((x) => x.j);
  const found = ranked.length;
  const newest = !jobs.length;
  if (newest) jobs = await searchJobs({ limit: 5 });

  const lines = (newest ? jobs.map((j) => ({ j, why: [], fit: 0 })) : ranked.slice(0, 5)).map(({ j, why, fit }, i) => {
    const bits = [j.location, j.salary].filter(Boolean).join(", ");
    const reasonText = why.length ? `lists ${why.slice(0, 3).join(", ")}` : "";
    const fitText = fit && (profile.skills || []).length ? `${fit}% fit with your profile` : "";
    const extra = [reasonText, fitText].filter(Boolean).join("; ");
    return `${i + 1}. **${fixTitle(j.title)}** at ${j.company.trim()} (${bits})${extra ? `: ${extra}` : ""}`;
  });

  let salaryLine = "";
  if (SALARY_ASK.test(question) && !newest) {
    // Yearly figures only (monthly or hourly ones would skew the range).
    const paid = ranked.map((x) => x.j).filter((j) => (j.salaryMin || j.salaryMax) >= 10000);
    if (paid.length >= 3) {
      const mids = paid.map((j) => ((j.salaryMin || j.salaryMax) + (j.salaryMax || j.salaryMin)) / 2).sort((a, b) => a - b);
      salaryLine = `\n\n${paid.length} of these listings show a salary: from ${money(mids[0])} to ${money(mids[mids.length - 1])} a year, median about ${money(mids[Math.floor(mids.length / 2)])}.`;
    }
  }

  const label = terms.length ? terms.map((t) => `**${t}**`).join(", ") : "";
  const why = reason === "daily_limit"
    ? "You've used today's AI requests, so this is a keyword search."
    : reason === "busy"
      ? "Gemini is very busy right now, so this is a keyword search."
      : "AI isn't set up on this server yet, so this is a keyword search.";
  const intro = newest
    ? `${why} I couldn't find listings for ${label || "that"}, so here are the newest remote jobs:`
    : exact
      ? `${why} I found ${found} job${found === 1 ? "" : "s"} for ${label}, ranked by matches in the title and tags, then by fit with your profile:`
      : `${why} No listing names ${strong.map((t) => `**${pretty(t)}**`).join(", ")} in its title or tags right now. These are the closest matches:`;
  const outro = reason === "daily_limit"
    ? "Tap a job to open it. Full Copilot answers come back when your AI requests reset at midnight UTC."
    : reason === "busy"
      ? "Tap a job to open it, or ask again in a minute for a full answer."
      : "Tap a job to open it. For full answers (advice, plans, comparisons), add a free Gemini key: see \"AI setup\" in the README.";
  return {
    reply: `${intro}\n\n${lines.join("\n")}${salaryLine}\n\n${outro}`,
    steps: [{ tool: "search_jobs", input: { query: terms.join(" ") }, summary: newest ? "No keyword matches, showing newest jobs" : `Keyword search ranked ${found} job${found === 1 ? "" : "s"}`, error: false }],
    jobs,
    actions: [],
    sources: { jobs: jobs.map((j) => ({ id: j.id, title: j.title, company: j.company, source: j.source, read: false })), market: [] },
    offline: true,
  };
}

// ---------- Resume tailoring and interview prep without AI ----------
// Built only from the user's own profile and the posting, so nothing is invented.

const SENIORITY_WORDS = /\b(senior|sr\.?|junior|jr\.?|lead|staff|principal|associate|intern)\b/gi;
const fixTitle = (t) => String(t).replace(/\s*[([][^)\]]*$/, "").replace(/\s+/g, " ").trim(); // drops an unclosed "(React"
const cleanTitle = (t) => fixTitle(t).replace(/\(.*?\)|\[.*?\]/g, "").replace(/\s[-–|,:].*$/, "").replace(/\s+/g, " ").trim();
const listText = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** The user's skills the posting asks for, and the posting's skills the user doesn't list. */
function skillOverlap(profile, job) {
  const text = norm(`${job.title} ${job.tags.join(" ")} ${job.description}`);
  const skills = [...new Set((profile.skills || []).filter(Boolean))];
  const have = skills.filter((s) => mentions(text, norm(s)) || job.tags.some((t) => canon(t) === canon(s))).map(pretty);
  const known = new Set(skills.map(canon));
  const vocab = COMMON_SKILLS.filter((k) => mentions(text, norm(k)));
  const seen = new Set();
  const missing = [...job.tags, ...vocab]
    .filter((t) => t && t.length > 1 && !GENERIC_TAGS.has(norm(t)) && !known.has(canon(t)) && !skills.some((s) => mentions(norm(t), norm(s))))
    .map(pretty)
    .filter((t) => !seen.has(canon(t)) && seen.add(canon(t)));
  return { have, missing: missing.slice(0, 6) };
}

/** Lines of the user's resume, most relevant to the job first. */
function resumeLines(profile, job) {
  const words = new Set([...job.tags.map(norm), ...norm(job.title).split(/\s+/)].filter((w) => w.length > 2));
  return String(profile.resume || "")
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z])/)
    .map((l) => l.replace(/^[\s•*\-–]+/, "").trim())
    .filter((l) => l.length > 15 && l.length < 260)
    .map((l, i) => ({ l, i, s: [...words].filter((w) => mentions(norm(l), w)).length }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.l);
}

export function offlineTailor(profile = {}, job) {
  const { have, missing } = skillOverlap(profile, job);
  const role = cleanTitle(job.title).replace(SENIORITY_WORDS, "").trim() || job.title;
  const top = (have.length ? have : profile.skills || []).slice(0, 3);
  const headline = profile.headline
    ? `${profile.headline}${top.length ? ` | ${top.join(" · ")}` : ""}`
    : `${profile.experienceLevel ? `${profile.experienceLevel} ` : ""}${role}${top.length ? ` | ${top.join(" · ")}` : ""}`;
  const lines = resumeLines(profile, job);
  const summary = [
    `${profile.headline || `${profile.experienceLevel || "Experienced"} professional`}${have.length ? ` with hands-on experience in ${listText(have.slice(0, 4))}` : ""}.`,
    lines[0] ? `Recent work: ${lines[0].replace(/\.$/, "")}.` : "",
    `Looking to bring these skills to the ${role} role at ${job.company}.`,
  ].filter(Boolean).join(" ");
  const bulletPoints = lines.slice(0, 5);
  if (bulletPoints.length < 4) {
    for (const s of have.slice(0, 4 - bulletPoints.length)) bulletPoints.push(`[Add a result where you used ${s}: what you built and, if you can, a number]`);
  }
  if (!bulletPoints.length) bulletPoints.push("[Add 3–5 achievements from your resume in the Profile tab, and they'll be reused here]");
  const name = profile.name || "";
  const coverLetter = [
    `Dear ${job.company} hiring team,`,
    `I'm applying for the ${fixTitle(job.title)} role. ${have.length ? `It asks for ${listText(have.slice(0, 3))}, which ${have.length === 1 ? "is" : "are"} part of my day-to-day work.` : "It's a strong match for the direction I want to grow in."}`,
    lines[0] ? `Most relevant to this role: ${lines[0].replace(/\.$/, "")}.` : "",
    `I work well remotely: I write things down, keep my team updated and manage my own time${profile.timeZone ? ` (I'm based in the ${profile.timeZone} time zone)` : ""}.`,
    `I'd welcome the chance to talk about how I can help ${job.company}.`,
    `Best regards,${name ? `\n${name}` : ""}`,
  ].filter(Boolean).join("\n\n");
  return { headline, summary, bulletPoints, keywordsToAdd: have.slice(0, 8), coverLetter, missingSkills: missing };
}

export function offlineInterview(profile = {}, job) {
  const { have, missing } = skillOverlap(profile, job);
  const tech = (have.length ? have : job.tags.filter((t) => !GENERIC_TAGS.has(norm(t))).map(pretty)).slice(0, 2);
  const role = cleanTitle(job.title);
  const story = resumeLines(profile, job)[0];
  const questions = [
    {
      question: `Why do you want this ${role} role at ${job.company}?`, type: "role-specific",
      whyTheyAsk: "They want to see that you've read the posting and have a real reason beyond \"it's remote\".",
      answerTips: `Name one thing about ${job.company} you looked up, then link it to what you want to do next${have.length ? `, mentioning ${listText(have.slice(0, 2))}` : ""}. Keep it under a minute.`,
    },
    ...tech.map((s) => ({
      question: `Walk me through a project where you used ${s}. What would you do differently now?`, type: "technical",
      whyTheyAsk: `The posting lists ${s}; they want depth, not just the keyword on your resume.`,
      answerTips: story && mentions(norm(story), norm(s))
        ? `Use this from your resume: "${story}". Explain the problem, your part, one trade-off you made, and the result.`
        : `Pick one concrete project. Explain the problem, your part, one trade-off you made, and the result. Be honest about what you'd change.`,
    })),
    {
      question: "Tell me about a time you disagreed with a teammate. How did you handle it?", type: "behavioral",
      whyTheyAsk: "Remote teams rely on written, respectful disagreement; they're checking how you work with others.",
      answerTips: "Use STAR (situation, task, action, result). Show you listened, backed your view with facts, and moved on once a decision was made.",
    },
    {
      question: "How do you stay productive and keep others in the loop when working remotely?", type: "culture",
      whyTheyAsk: "They need to trust that you'll work well without someone next to you.",
      answerTips: `Describe your routine: how you plan your day, when you post updates, and how you ask for help when blocked${profile.timeZone ? `. Mention your time zone (${profile.timeZone}) and your overlap hours` : ""}.`,
    },
    {
      question: "Tell me about something you learned quickly because a project needed it.", type: "behavioral",
      whyTheyAsk: "Roles change fast; they want to see how you pick things up.",
      answerTips: missing.length
        ? `Good chance to address a gap: the posting mentions ${listText(missing.slice(0, 2))}. Show how you'd ramp up, using a time you learned something similar.`
        : "Pick a specific example, how you learned (docs, small prototype, asking someone), and how fast you were productive.",
    },
  ];
  return {
    questions: questions.slice(0, 6),
    questionsToAskThem: [
      "What would a great first 90 days look like in this role?",
      "How does the team communicate and make decisions across time zones?",
      `What's the biggest challenge the team is working on right now?`,
    ],
    prepChecklist: [
      `Re-read the ${job.company.trim()} posting and note the 3 requirements you match best.`,
      "Prepare 2–3 STAR stories (a success, a conflict, a mistake you learned from).",
      ...(missing.length ? [`Brush up on ${listText(missing.slice(0, 3))}, which the posting mentions and your profile doesn't.`] : []),
      "Test your camera, mic and internet; join the call 5 minutes early.",
      "Have your questions for them written down.",
    ],
  };
}
