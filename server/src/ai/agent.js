// Career Copilot: a tool-using agent (works with Gemini or Claude, see ai/llm.js).
//
// The model decides which tools to call (search jobs, read a posting, pull
// market stats, save a job for the user) and loops until it can answer.
// Every tool call is recorded as a "step" so the mobile app can show the
// agent's reasoning trail — useful for users, and great for demos.
import { AIError, MINIMAL_PERSONAL_DATA, runToolLoop } from "./llm.js";
import { profileToText } from "./prompts.js";
import { getCategories, getJobById, getMarketInsights, searchJobs } from "../jobs.js";
import { getTracker } from "../userData.js";

const MAX_TOOL_ROUNDS = 8;

const tools = [
  {
    name: "search_jobs",
    description:
      "Search the live remote job board. Returns up to `limit` compact job listings (id, title, company, location, salary, tags). " +
      "Use short keyword queries (e.g. 'react native', 'data analyst'), and call it several times with different keywords to widen the search.",
    schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Keywords matched against title, company, tags and description." },
        category: { type: "string", description: "Exact category name, from list_categories. Optional." },
        job_type: { type: "string", enum: ["full_time", "part_time", "contract", "freelance", "internship"] },
        location: { type: "string", description: "Region the candidate is in, e.g. 'India', 'Europe', 'USA'. Worldwide jobs always match." },
        min_salary: { type: "integer", description: "Minimum yearly salary in USD." },
        limit: { type: "integer", description: "Max results, default 8, max 20." },
      },
      required: ["query"],
    },
  },
  {
    name: "list_categories",
    description: "List the job categories available on the board.",
    schema: { type: "object", properties: {} },
  },
  {
    name: "get_job_details",
    description: "Get the full description, requirements and apply link of one job by its id.",
    schema: {
      type: "object",
      properties: { job_id: { type: "string" } },
      required: ["job_id"],
    },
  },
  {
    name: "get_market_insights",
    description:
      "Aggregate market data for a keyword: number of openings, most requested skills, average salary range and top locations. " +
      "Use it for questions about demand, salaries or which skills to learn.",
    schema: {
      type: "object",
      properties: { query: { type: "string", description: "Role or skill keyword, e.g. 'react'." } },
      required: ["query"],
    },
  },
  {
    name: "save_job",
    description:
      "Save a job to the user's tracker in the app. Only call this when the user asked you to save, shortlist or bookmark jobs.",
    schema: {
      type: "object",
      properties: {
        job_id: { type: "string" },
        note: { type: "string", description: "One short line on why it fits the user." },
      },
      required: ["job_id"],
    },
  },
  {
    name: "get_my_applications",
    description:
      "List the jobs in the user's tracker with their status (saved, applied, interview, offer, closed), dates and notes. " +
      "Use it for questions about the user's own applications, follow-ups or progress.",
    schema: { type: "object", properties: {} },
  },
  {
    name: "add_reminder",
    description:
      "Set a reminder in the app for one of the user's jobs, e.g. to follow up on an application. " +
      "Only call this when the user asks for a reminder. The job is saved to the tracker if it isn't already.",
    schema: {
      type: "object",
      properties: {
        job_id: { type: "string" },
        days_from_now: { type: "integer", description: "When to remind, in days from today (1-60). Default 7." },
        note: { type: "string", description: "What to do, e.g. 'Follow up with the recruiter'." },
      },
      required: ["job_id"],
    },
  },
  {
    name: "draft_follow_up_email",
    description:
      "Show the user an email draft they can copy or send themselves (it is never sent automatically). " +
      "Use it when the user asks for a follow-up, thank-you or application email. Write the full draft yourself, " +
      "based on the job and the user's profile, without placeholders except the recipient's name.",
    schema: {
      type: "object",
      properties: {
        job_id: { type: "string", description: "The job the email is about, if any." },
        subject: { type: "string" },
        body: { type: "string", description: "Plain-text email body, under 180 words." },
      },
      required: ["subject", "body"],
    },
  },
];

function compactJob(job) {
  return {
    id: job.id,
    title: job.title,
    company: job.company,
    location: job.location,
    jobType: job.jobType,
    salary: job.salary || "not listed",
    tags: job.tags.slice(0, 6),
    postedAt: job.publishedAt?.slice(0, 10),
  };
}

/** Runs one tool. Returns { content (string for the model), summary (for the UI) }. */
async function runTool(name, input, ctx) {
  switch (name) {
    case "search_jobs": {
      const results = await searchJobs({
        query: input.query,
        category: input.category,
        jobType: input.job_type,
        location: input.location,
        minSalary: input.min_salary,
        limit: Math.min(input.limit || 8, 20),
      });
      results.forEach((j) => ctx.mentionedJobs.set(j.id, j));
      return {
        content: JSON.stringify(results.map(compactJob)),
        summary: `Found ${results.length} job${results.length === 1 ? "" : "s"} for "${input.query}"`,
      };
    }
    case "list_categories": {
      const categories = await getCategories();
      return { content: JSON.stringify(categories), summary: `Listed ${categories.length} categories` };
    }
    case "get_job_details": {
      const job = await getJobById(input.job_id);
      if (!job) return { content: `No job with id ${input.job_id}`, summary: "Job not found", isError: true };
      ctx.mentionedJobs.set(job.id, job);
      ctx.readJobs.add(job.id);
      return {
        content: JSON.stringify({ ...compactJob(job), category: job.category, description: job.description, applyUrl: job.url }),
        summary: `Read "${job.title}" at ${job.company}`,
      };
    }
    case "get_market_insights": {
      const insights = await getMarketInsights(input.query);
      ctx.market.push({ query: input.query, openings: insights.totalOpenings });
      return {
        content: JSON.stringify(insights),
        summary: `Analyzed ${insights.totalOpenings} openings for "${input.query}"`,
      };
    }
    case "save_job": {
      const job = await getJobById(input.job_id);
      if (!job) return { content: `No job with id ${input.job_id}`, summary: "Job not found", isError: true };
      ctx.mentionedJobs.set(job.id, job);
      // The server doesn't own the user's data: the app applies this action locally.
      ctx.actions.push({ type: "save_job", jobId: job.id, note: input.note || "" });
      return { content: `Saved "${job.title}" to the user's tracker.`, summary: `Saved "${job.title}"` };
    }
    case "get_my_applications": {
      const entries = ctx.userId ? Object.values(getTracker(ctx.userId)) : [];
      const day = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : undefined);
      const list = entries.slice(0, 40).map((e) => ({
        jobId: e.job.id,
        title: e.job.title,
        company: e.job.company,
        status: e.status,
        savedOn: day(e.savedAt),
        appliedOn: day(e.appliedAt),
        followUpOn: day(e.followUpAt),
        interviewOn: day(e.interviewAt),
        note: e.note || undefined,
      }));
      entries.forEach((e) => ctx.mentionedJobs.set(e.job.id, e.job));
      return { content: JSON.stringify(list), summary: `Checked your ${list.length} tracked job${list.length === 1 ? "" : "s"}` };
    }
    case "add_reminder": {
      const job = await getJobById(input.job_id);
      if (!job) return { content: `No job with id ${input.job_id}`, summary: "Job not found", isError: true };
      ctx.mentionedJobs.set(job.id, job);
      const days = Math.min(60, Math.max(1, Number(input.days_from_now) || 7));
      const at = new Date(Date.now() + days * 86400000);
      at.setHours(9, 0, 0, 0);
      ctx.actions.push({ type: "add_reminder", jobId: job.id, at: at.getTime(), note: String(input.note || "Follow up on your application").slice(0, 200) });
      return { content: `Reminder set for ${at.toDateString()} for "${job.title}".`, summary: `Reminder in ${days} day${days === 1 ? "" : "s"} for "${job.title}"` };
    }
    case "draft_follow_up_email": {
      const job = input.job_id ? await getJobById(input.job_id) : null;
      if (job) ctx.mentionedJobs.set(job.id, job);
      ctx.actions.push({ type: "draft_email", jobId: job?.id, subject: String(input.subject).slice(0, 200), body: String(input.body).slice(0, 4000) });
      return { content: "The draft is shown to the user with Copy and Open in mail buttons. Don't repeat it in your reply; just introduce it in one line.", summary: "Drafted an email" };
    }
    default:
      return { content: `Unknown tool ${name}`, summary: `Unknown tool ${name}`, isError: true };
  }
}

function systemPrompt(profile) {
  return `You are Driftwork Copilot, an AI career agent inside a remote-jobs app.
You help the user find remote jobs that genuinely fit them, understand the market, and plan their next steps.

How to work:
- Use the tools to ground every claim about jobs, salaries or demand in real data from the board. Never invent job listings or ids.
- When recommending jobs, search with a few different keywords, check details of the most promising ones, then recommend the best 2-4 with a one-line reason each, citing them by title and company.
- Be honest about fit: say when a role is a stretch and what the user would need to learn.
- Keep answers short and scannable for a phone screen: brief paragraphs or "- " bullet lists, no tables, no headings larger than bold text.
- If the job board has nothing relevant, say so and suggest adjacent roles or skills.
- You can set reminders and draft emails for the user with your tools, but you can't send anything or apply for them.
- When the user mentions "my applications", what to follow up on, or their progress, check get_my_applications first.

Today's date: ${new Date().toISOString().slice(0, 10)}.

USER PROFILE
${profileToText(profile, { minimal: MINIMAL_PERSONAL_DATA })}`;
}

/**
 * @param {{ history: {role: 'user'|'assistant', content: string}[], profile: object, userId?: number,
 *           onText?: (delta: string) => void, onStep?: (step: object) => void }} params
 * @returns {Promise<{ reply: string, steps: object[], jobs: object[], actions: object[], sources: object }>}
 */
export async function runCopilot({ history, profile, userId, onText, onStep }) {
  if (!Array.isArray(history) || !history.length || history[history.length - 1].role !== "user") {
    throw new AIError("history must end with a user message", 400);
  }

  const ctx = { userId, mentionedJobs: new Map(), readJobs: new Set(), market: [], actions: [] };
  const steps = [];
  const result = await runToolLoop({
    onText,
    system: systemPrompt(profile),
    history: history.slice(-20).map((m) => ({ role: m.role, content: String(m.content).slice(0, 8000) })),
    tools,
    maxRounds: MAX_TOOL_ROUNDS,
    runTool: async (name, input) => {
      let out;
      try {
        out = await runTool(name, input, ctx);
      } catch (err) {
        out = { content: `Tool failed: ${err.message}`, summary: `${name} failed`, isError: true };
      }
      const step = { tool: name, input, summary: out.summary, error: !!out.isError };
      steps.push(step);
      onStep?.(step);
      return out;
    },
  });

  if (result.exhausted) {
    return finish("I ran out of steps while researching. Here's what I found so far — try asking a narrower question.", steps, ctx);
  }
  let reply = result.text;
  if (result.truncated) reply += "\n\n(Reply was cut short.)";
  return finish(reply || "I couldn't come up with an answer. Try rephrasing your question.", steps, ctx);
}

function finish(reply, steps, ctx) {
  // Return only the jobs the reply actually mentions (by title), falling back to the saved ones.
  const lower = reply.toLowerCase();
  const all = [...ctx.mentionedJobs.values()];
  let jobs = all.filter((j) => lower.includes(j.title.toLowerCase()) || lower.includes(j.company.toLowerCase()));
  const savedIds = new Set(ctx.actions.map((a) => a.jobId));
  for (const j of all) if (savedIds.has(j.id) && !jobs.includes(j)) jobs.push(j);
  // Sources: the listings the answer drew on (read in full or named in it), and any market data used.
  const sourceJobs = all.filter((j) => ctx.readJobs.has(j.id) || jobs.includes(j));
  const sources = {
    jobs: sourceJobs.slice(0, 8).map((j) => ({ id: j.id, title: j.title, company: j.company, source: j.source, read: ctx.readJobs.has(j.id) })),
    market: ctx.market,
  };
  return { reply, steps, jobs: jobs.slice(0, 6), actions: ctx.actions, sources };
}
