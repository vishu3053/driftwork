// Driftwork API server: accounts, job feed, user data sync and AI agents.
// The Claude API key lives here, never in the mobile app.
import express from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { getAllJobs, getCategories, getJobById, getSourceStatus, searchJobs } from './jobs.js';
import { matchJobs, tailorResume, interviewPrep } from './ai/features.js';
import { runCopilot } from './ai/agent.js';
import { MODEL, toAIError, AIError, aiStatus, isOffline } from './ai/claude.js';
import { keywordMatch, offlineCopilot } from './ai/offline.js';
import { HttpError, deleteUser, login, requestPasswordReset, requireAuth, resetPassword, signup } from './auth.js';
import { deleteTrackerEntry, getProfile, getTracker, mergeTracker, saveProfile, upsertTrackerEntry } from './userData.js';

const app = express();
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '200kb' }));

// Wraps async handlers so errors become clean JSON responses.
const handle = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (err) {
    const e = err instanceof HttpError || err instanceof AIError ? err : toAIError(err);
    console.error(`[${req.method} ${req.path}]`, err.message);
    res.status(e.status || 500).json({ error: e.message, ...(e.code ? { code: e.code } : {}) });
  }
};

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' } });
const aiLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false,
  keyGenerator: (req) => `user-${req.user?.id}`,
  message: { error: 'You have reached the hourly AI limit. Try again later.' } });

// ---------- Health ----------
app.get('/api/health', handle(async () => {
  const { live, jobs } = await getAllJobs();
  return { ok: true, model: MODEL, ai: aiStatus(), liveJobs: live, jobCount: jobs.length };
}));

// ---------- Auth ----------
app.post('/api/auth/signup', authLimiter, handle((req) => signup(req.body || {})));
app.post('/api/auth/login', authLimiter, handle((req) => login(req.body || {})));
// Password reset: stricter limits on top of the per-code attempt cap.
const resetRequestLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Too many reset requests. Please wait a few minutes and try again.' } });
const resetVerifyLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' } });
app.post('/api/auth/forgot-password', resetRequestLimiter, handle((req) => requestPasswordReset(req.body || {})));
app.post('/api/auth/reset-password', resetVerifyLimiter, handle((req) => resetPassword(req.body || {})));
app.get('/api/me', requireAuth, handle((req) => ({ user: req.user })));
app.delete('/api/me', requireAuth, handle((req) => {
  deleteUser(req.user.id);
  return { ok: true };
}));

// ---------- User data (synced across devices) ----------
app.get('/api/me/profile', requireAuth, handle((req) => getProfile(req.user.id)));
app.put('/api/me/profile', requireAuth, handle((req) => saveProfile(req.user.id, req.body?.profile)));
app.get('/api/me/tracker', requireAuth, handle((req) => ({ tracker: getTracker(req.user.id) })));
app.post('/api/me/tracker/merge', requireAuth, handle((req) => ({ tracker: mergeTracker(req.user.id, req.body?.tracker) })));
app.put('/api/me/tracker/:jobId', requireAuth, handle((req) => ({ entry: upsertTrackerEntry(req.user.id, req.params.jobId, req.body || {}) })));
app.delete('/api/me/tracker/:jobId', requireAuth, handle((req) => {
  deleteTrackerEntry(req.user.id, req.params.jobId);
  return { ok: true };
}));

// ---------- Jobs (public) ----------
app.get('/api/jobs', handle(async (req) => {
  const { q, category, jobType, location, minSalary, source, limit } = req.query;
  const jobs = await searchJobs({
    query: q,
    category,
    jobType,
    location,
    source,
    minSalary: minSalary ? Number(minSalary) : undefined,
    limit: limit ? Math.min(Number(limit), 200) : 80,
  });
  const { live } = await getAllJobs();
  return { jobs, live };
}));
app.get('/api/categories', handle(async () => ({ categories: await getCategories() })));
app.get('/api/sources', handle(() => getSourceStatus()));
app.get('/api/jobs/:id', handle(async (req) => {
  const job = await getJobById(req.params.id);
  if (!job) throw new HttpError(404, 'Job not found');
  return { job };
}));

// ---------- AI (signed-in users only, to protect the API budget) ----------
async function jobsFromIds(ids = []) {
  const jobs = (await Promise.all(ids.slice(0, 12).map(getJobById))).filter(Boolean);
  if (!jobs.length) throw new HttpError(400, 'No valid jobs provided');
  return jobs;
}
// Offline mode: without working Claude credentials, matching and the Copilot use free
// fallbacks (keyword scoring, plain job search) and say so via `mode: 'offline'`.
async function withOfflineFallback(live, offline) {
  if (!aiStatus().live) return { ...(await offline()), mode: 'offline' };
  try {
    return { ...(await live()), mode: 'ai' };
  } catch (err) {
    if (isOffline(err)) return { ...(await offline()), mode: 'offline' };
    throw err;
  }
}
app.post('/api/ai/match', requireAuth, aiLimiter, handle(async (req) => {
  const jobs = await jobsFromIds(req.body.jobIds);
  return withOfflineFallback(
    async () => ({ matches: await matchJobs(req.body.profile, jobs) }),
    async () => ({ matches: keywordMatch(req.body.profile, jobs) }),
  );
}));
app.post('/api/ai/tailor', requireAuth, aiLimiter, handle(async (req) => ({ result: await tailorResume(req.body.profile, (await jobsFromIds([req.body.jobId]))[0]) })));
app.post('/api/ai/interview', requireAuth, aiLimiter, handle(async (req) => ({ result: await interviewPrep(req.body.profile, (await jobsFromIds([req.body.jobId]))[0]) })));
app.post('/api/agent/chat', requireAuth, aiLimiter, handle((req) =>
  withOfflineFallback(
    () => runCopilot({ history: req.body.history, profile: req.body.profile }),
    () => offlineCopilot({ history: req.body.history }),
  )));

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, '0.0.0.0', () => {
  const ai = aiStatus();
  console.log(`Driftwork API running on http://localhost:${PORT} (model: ${MODEL}, AI ${ai.live ? 'on' : 'offline: free fallbacks active'})`);
  getAllJobs(); // warm the job cache
});
