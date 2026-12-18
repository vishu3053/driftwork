// Driftwork API server: job feed + AI agent endpoints.
// The Claude API key lives here, never in the mobile app.
import express from "express";
import cors from "cors";
import { getAllJobs, getCategories, getJobById, searchJobs } from "./jobs.js";
import { matchJobs, tailorResume, interviewPrep } from "./ai/features.js";
import { runCopilot } from "./ai/agent.js";
import { MODEL, toAIError, AIError } from "./ai/claude.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "200kb" }));

// Wraps async handlers so errors become clean JSON responses.
const handle = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (err) {
    const e = err instanceof AIError ? err : toAIError(err);
    console.error(`[${req.method} ${req.path}]`, err.message);
    res.status(e.status || 500).json({ error: e.message });
  }
};

app.get("/api/health", handle(async () => {
  const { live, jobs } = await getAllJobs();
  return { ok: true, model: MODEL, liveJobs: live, jobCount: jobs.length };
}));

app.get("/api/jobs", handle(async (req) => {
  const { q, category, jobType, location, minSalary, limit } = req.query;
  const jobs = await searchJobs({
    query: q,
    category,
    jobType,
    location,
    minSalary: minSalary ? Number(minSalary) : undefined,
    limit: limit ? Math.min(Number(limit), 150) : 100,
  });
  const { live } = await getAllJobs();
  return { jobs, live, source: live ? "Remotive" : "Driftwork sample" };
}));

app.get("/api/categories", handle(async () => ({ categories: await getCategories() })));

app.get("/api/jobs/:id", handle(async (req) => {
  const job = await getJobById(req.params.id);
  if (!job) throw new AIError("Job not found", 404);
  return { job };
}));

// Resolve jobs from ids so the client can't inject arbitrary job text.
async function jobsFromIds(ids = []) {
  const jobs = (await Promise.all(ids.slice(0, 12).map(getJobById))).filter(Boolean);
  if (!jobs.length) throw new AIError("No valid jobs provided", 400);
  return jobs;
}

app.post("/api/ai/match", handle(async (req) => {
  const jobs = await jobsFromIds(req.body.jobIds);
  return { matches: await matchJobs(req.body.profile, jobs) };
}));

app.post("/api/ai/tailor", handle(async (req) => {
  const [job] = await jobsFromIds([req.body.jobId]);
  return { result: await tailorResume(req.body.profile, job) };
}));

app.post("/api/ai/interview", handle(async (req) => {
  const [job] = await jobsFromIds([req.body.jobId]);
  return { result: await interviewPrep(req.body.profile, job) };
}));

app.post("/api/agent/chat", handle(async (req) => runCopilot({ history: req.body.history, profile: req.body.profile })));

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Driftwork API running on http://localhost:${PORT} (model: ${MODEL})`);
  getAllJobs(); // warm the job cache
});
