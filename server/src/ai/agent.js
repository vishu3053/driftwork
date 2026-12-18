// Career Copilot: a tool-using agent built on the Claude Messages API.
//
// The model decides which tools to call (search jobs, read a posting, pull
// market stats, save a job for the user) and loops until it can answer.
// Every tool call is recorded as a "step" so the mobile app can show the
// agent's reasoning trail — useful for users, and great for demos.
import { createMessage, profileToText, AIError } from "./claude.js";
import { getCategories, getJobById, getMarketInsights, searchJobs } from "../jobs.js";

const MAX_TOOL_ROUNDS = 8;

const tools = [
  {
    name: "search_jobs",
    description:
      "Search the live remote job board. Returns up to `limit` compact job listings (id, title, company, location, salary, tags). " +
      "Use short keyword queries (e.g. 'react native', 'data analyst'), and call it several times with different keywords to widen the search.",
    input_schema: {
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
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "get_job_details",
    description: "Get the full description, requirements and apply link of one job by its id.",
    input_schema: {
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
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "Role or skill keyword, e.g. 'react'." } },
      required: ["query"],
    },
  },
  {
    name: "save_job",
    description:
      "Save a job to the user's tracker in the app. Only call this when the user asked you to save, shortlist or bookmark jobs.",
    input_schema: {
      type: "object",
      properties: {
        job_id: { type: "string" },
        note: { type: "string", description: "One short line on why it fits the user." },
      },
      required: ["job_id"],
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
      return {
        content: JSON.stringify({ ...compactJob(job), category: job.category, description: job.description, applyUrl: job.url }),
        summary: `Read "${job.title}" at ${job.company}`,
      };
    }
    case "get_market_insights": {
      const insights = await getMarketInsights(input.query);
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

Today's date: ${new Date().toISOString().slice(0, 10)}.

USER PROFILE
${profileToText(profile)}`;
}

/**
 * @param {{ history: {role: 'user'|'assistant', content: string}[], profile: object }} params
 * @returns {Promise<{ reply: string, steps: object[], jobs: object[], actions: object[] }>}
 */
export async function runCopilot({ history, profile }) {
  if (!Array.isArray(history) || !history.length || history[history.length - 1].role !== "user") {
    throw new AIError("history must end with a user message", 400);
  }

  // Earlier turns arrive as plain text from the app; the current turn's tool
  // calls are appended in full so the model sees its own work.
  const messages = history.slice(-20).map((m) => ({ role: m.role, content: String(m.content).slice(0, 8000) }));
  const ctx = { mentionedJobs: new Map(), actions: [] };
  const steps = [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const response = await createMessage({
      system: systemPrompt(profile),
      tools,
      output_config: { effort: "medium" },
      messages,
    });

    const toolUses = response.content.filter((b) => b.type === "tool_use");
    if (response.stop_reason !== "tool_use" || !toolUses.length) {
      let reply = response.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      if (response.stop_reason === "max_tokens") reply += "\n\n(Reply was cut short.)";
      return finish(reply || "I couldn't come up with an answer. Try rephrasing your question.", steps, ctx);
    }

    if (round === MAX_TOOL_ROUNDS) break;

    messages.push({ role: "assistant", content: response.content });

    // Run independent tool calls in parallel and return all results in ONE user message.
    const results = await Promise.all(
      toolUses.map(async (call) => {
        let out;
        try {
          out = await runTool(call.name, call.input || {}, ctx);
        } catch (err) {
          out = { content: `Tool failed: ${err.message}`, summary: `${call.name} failed`, isError: true };
        }
        steps.push({ tool: call.name, input: call.input, summary: out.summary, error: !!out.isError });
        return { type: "tool_result", tool_use_id: call.id, content: out.content, ...(out.isError ? { is_error: true } : {}) };
      }),
    );
    messages.push({ role: "user", content: results });
  }

  return finish(
    "I ran out of steps while researching. Here's what I found so far — try asking a narrower question.",
    steps,
    ctx,
  );
}

function finish(reply, steps, ctx) {
  // Return only the jobs the reply actually mentions (by title), falling back to the saved ones.
  const lower = reply.toLowerCase();
  const all = [...ctx.mentionedJobs.values()];
  let jobs = all.filter((j) => lower.includes(j.title.toLowerCase()) || lower.includes(j.company.toLowerCase()));
  const savedIds = new Set(ctx.actions.map((a) => a.jobId));
  for (const j of all) if (savedIds.has(j.id) && !jobs.includes(j)) jobs.push(j);
  return { reply, steps, jobs: jobs.slice(0, 6), actions: ctx.actions };
}
