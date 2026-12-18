// Driftwork API server: accounts, job feed, user data sync, job alerts and AI agents.
// The AI provider's API key lives here, never in the mobile app.
import express from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { getAllJobs, getCategories, getCompany, getJobById, getSourceStatus, onJobsRefreshed, refreshJobs, searchJobs, suggestSkills } from './jobs.js';
import { matchJobs, tailorResume, interviewPrep } from './ai/features.js';
import { runCopilot } from './ai/agent.js';
import { AIError, MODEL, aiStatus, isOffline, toAIError, transcribe } from './ai/llm.js';
import { keywordMatch, offlineCopilot, offlineTailor, offlineInterview } from './ai/offline.js';
import { OFFLINE } from './ai/errors.js';
import { importResume } from './ai/resume.js';
import { dailyLimitError, getUsage, limitReached, recordUsage } from './ai/usage.js';
import {
  HttpError, changePassword, confirmEmailChange, deleteUser, login, requestEmailChange, requestPasswordReset,
  requireAuth, resendVerification, resetPassword, signup, verifyEmail,
} from './auth.js';
import { socialConfig, socialSignIn } from './social.js';
import {
  clearFeedback, deleteChat, deleteTrackerEntry, getChat, getFeedback, getProfile, getTracker, listChats, mergeTracker,
  saveChat, saveProfile, setFeedback, upsertTrackerEntry,
} from './userData.js';
import { createSearch, deleteSearch, listSearches, markSearchSeen, pushNewMatches, registerPushToken, removePushToken, updateSearch } from './alerts.js';

const app = express();
app.set('trust proxy', 1);
app.use(cors());
// Resume PDFs and voice clips arrive as base64, so those two routes accept larger bodies.
app.use(['/api/ai/resume', '/api/ai/transcribe'], express.json({ limit: '8mb' }));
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
  return { ok: true, model: MODEL, ai: aiStatus(), social: socialConfig(), liveJobs: live, jobCount: jobs.length };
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
// Sign in with Google / Apple (the app sends the provider's ID token).
app.post('/api/auth/social/:provider', authLimiter, handle((req) => socialSignIn(req.params.provider, req.body || {})));

app.get('/api/me', requireAuth, handle((req) => ({ user: req.user })));
// Account security: verify email, change password, change email.
const codeLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
  keyGenerator: (req) => `user-${req.user?.id}`,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' } });
app.post('/api/me/verify-email/resend', requireAuth, codeLimiter, handle((req) => resendVerification(req.user.id)));
app.post('/api/me/verify-email', requireAuth, codeLimiter, handle((req) => verifyEmail(req.user.id, req.body || {})));
app.post('/api/me/password', requireAuth, codeLimiter, handle((req) => changePassword(req.user.id, req.body || {})));
app.post('/api/me/email', requireAuth, codeLimiter, handle((req) => requestEmailChange(req.user.id, req.body || {})));
app.post('/api/me/email/confirm', requireAuth, codeLimiter, handle((req) => confirmEmailChange(req.user.id, req.body || {})));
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

// Hide / Not interested.
app.get('/api/me/feedback', requireAuth, handle((req) => ({ feedback: getFeedback(req.user.id) })));
app.put('/api/me/feedback/:jobId', requireAuth, handle((req) => setFeedback(req.user.id, req.params.jobId, req.body || {})));
app.delete('/api/me/feedback/:jobId', requireAuth, handle((req) => clearFeedback(req.user.id, req.params.jobId)));
app.delete('/api/me/feedback', requireAuth, handle((req) => clearFeedback(req.user.id)));

// Saved searches + alerts.
app.get('/api/me/searches', requireAuth, handle((req) => listSearches(req.user.id)));
app.post('/api/me/searches', requireAuth, handle((req) => createSearch(req.user.id, req.body || {})));
app.patch('/api/me/searches/:id', requireAuth, handle((req) => updateSearch(req.user.id, req.params.id, req.body || {})));
app.post('/api/me/searches/:id/seen', requireAuth, handle((req) => markSearchSeen(req.user.id, req.params.id)));
app.delete('/api/me/searches/:id', requireAuth, handle((req) => deleteSearch(req.user.id, req.params.id)));
app.post('/api/me/push-tokens', requireAuth, handle((req) => registerPushToken(req.user.id, req.body || {})));
app.delete('/api/me/push-tokens', requireAuth, handle((req) => removePushToken(req.user.id, req.body?.token)));

// Saved Copilot chats.
app.get('/api/me/chats', requireAuth, handle((req) => ({ chats: listChats(req.user.id) })));
app.get('/api/me/chats/:id', requireAuth, handle((req) => getChat(req.user.id, req.params.id)));
app.put('/api/me/chats/:id', requireAuth, handle((req) => saveChat(req.user.id, req.params.id, req.body || {})));
app.delete('/api/me/chats/:id', requireAuth, handle((req) => deleteChat(req.user.id, req.params.id)));

app.get('/api/me/usage', requireAuth, handle((req) => getUsage(req.user.id)));

// ---------- Jobs (public) ----------
app.get('/api/jobs', handle(async (req) => {
  const { q, category, jobType, location, minSalary, source, sort, company, limit } = req.query;
  const jobs = await searchJobs({
    query: q,
    category,
    jobType,
    location,
    source,
    company,
    sort: ['date', 'salary'].includes(sort) ? sort : undefined,
    minSalary: minSalary ? Number(minSalary) : undefined,
    limit: limit ? Math.min(Number(limit), 200) : 80,
  });
  const { live } = await getAllJobs();
  return { jobs, live };
}));
app.get('/api/categories', handle(async () => ({ categories: await getCategories() })));
app.get('/api/companies/:name', handle(async (req) => {
  const company = await getCompany(req.params.name);
  if (!company) throw new HttpError(404, 'No open roles from this company right now.');
  return { company };
}));
app.get('/api/skills', handle(async (req) => ({ skills: await suggestSkills(String(req.query.q || '').slice(0, 40)) })));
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

/**
 * Runs one AI feature for a user: checks the daily limit, counts the request, and adds `usage`.
 * Matching and the Copilot pass a free fallback (keyword scoring, plain job search), used when AI is
 * offline or today's limit is used up; the response says so with `mode: 'offline'` and `reason`.
 */
async function aiRequest(req, live, fallback) {
  const userId = req.user.id;
  const offline = async (reason) => {
    if (!fallback) throw reason === 'daily_limit' ? dailyLimitError() : OFFLINE();
    return { ...(await fallback(reason)), mode: 'offline', reason, usage: getUsage(userId) };
  };
  if (!aiStatus().live) return offline('offline');
  if (limitReached(userId)) return offline('daily_limit');
  try {
    const result = await live();
    return { ...result, mode: 'ai', usage: recordUsage(userId) };
  } catch (err) {
    if (isOffline(err)) return offline('offline');
    // Gemini overloaded (503) or the free tier's rate limit hit (429), even after retries:
    // use the free fallback for now rather than failing.
    if (fallback && (err.status === 503 || err.status === 429)) return offline('busy');
    throw err;
  }
}

const notInterested = (userId) => getFeedback(userId).filter((f) => f.kind === 'not_interested');

app.post('/api/ai/match', requireAuth, aiLimiter, handle(async (req) => {
  const jobs = await jobsFromIds(req.body.jobIds);
  const dismissed = notInterested(req.user.id);
  return aiRequest(
    req,
    async () => ({ matches: await matchJobs(req.body.profile, jobs, dismissed) }),
    async () => ({ matches: keywordMatch(req.body.profile, jobs, dismissed) }),
  );
}));
app.post('/api/ai/tailor', requireAuth, aiLimiter, handle(async (req) => {
  const [job] = await jobsFromIds([req.body.jobId]);
  return aiRequest(req, async () => ({ result: await tailorResume(req.body.profile, job) }), async () => ({ result: offlineTailor(req.body.profile, job) }));
}));
app.post('/api/ai/interview', requireAuth, aiLimiter, handle(async (req) => {
  const [job] = await jobsFromIds([req.body.jobId]);
  return aiRequest(req, async () => ({ result: await interviewPrep(req.body.profile, job) }), async () => ({ result: offlineInterview(req.body.profile, job) }));
}));

// Resume PDF -> profile fields. Text extraction is free; filling the fields uses AI when it's available.
app.post('/api/ai/resume', requireAuth, aiLimiter, handle(async (req) => {
  const base64 = req.body?.base64;
  const useAI = aiStatus().live && !limitReached(req.user.id);
  try {
    const result = await importResume({ base64, useAI });
    return { ...result, usage: useAI ? recordUsage(req.user.id) : getUsage(req.user.id) };
  } catch (err) {
    if (useAI && isOffline(err)) return { ...(await importResume({ base64, useAI: false })), usage: getUsage(req.user.id) };
    throw err;
  }
}));

// Voice input on phones (browsers use their own speech recognition).
app.post('/api/ai/transcribe', requireAuth, aiLimiter, handle(async (req) => {
  const { base64, mimeType } = req.body || {};
  if (!base64 || !/^audio\/[\w.+-]+$/.test(String(mimeType))) throw new HttpError(400, 'Send a short audio clip.');
  if (base64.length > 6_000_000) throw new HttpError(413, 'That recording is too long. Keep it under a minute.');
  return aiRequest(req, async () => ({ text: await transcribe({ audioBase64: base64, mimeType }) }));
}));

const copilotHistory = (body) => (Array.isArray(body?.history) ? body.history : []);

app.post('/api/agent/chat', requireAuth, aiLimiter, handle((req) =>
  aiRequest(
    req,
    () => runCopilot({ history: copilotHistory(req.body), profile: req.body.profile, userId: req.user.id }),
    (reason) => offlineCopilot({ history: copilotHistory(req.body), profile: req.body.profile, reason }),
  )));

// Streaming Copilot (Server-Sent Events): `step` events as tools run, `text` deltas as the reply
// is written, then one `done` event with the full result (same shape as /api/agent/chat).
app.post('/api/agent/chat/stream', requireAuth, aiLimiter, async (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  let closed = false;
  res.on('close', () => (closed = true));
  const send = (event, data) => !closed && res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const heartbeat = setInterval(() => !closed && res.write(': ping\n\n'), 15000);
  try {
    const history = copilotHistory(req.body);
    const result = await aiRequest(
      req,
      () => runCopilot({
        history,
        profile: req.body.profile,
        userId: req.user.id,
        onText: (delta) => send('text', { delta }),
        onStep: (step) => send('step', step),
      }),
      async (reason) => {
        const out = await offlineCopilot({ history, profile: req.body.profile, reason });
        out.steps.forEach((step) => send('step', step));
        // Stream the canned reply word by word too, so both modes feel the same.
        for (const piece of out.reply.match(/\S+\s*/g) || []) {
          if (closed) break;
          send('text', { delta: piece });
          await new Promise((r) => setTimeout(r, 12));
        }
        return out;
      },
    );
    send('done', result);
  } catch (err) {
    const e = err instanceof HttpError || err instanceof AIError ? err : toAIError(err);
    console.error('[POST /api/agent/chat/stream]', err.message);
    send('error', { error: e.message, status: e.status || 500, ...(e.code ? { code: e.code } : {}) });
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
});

// Job alerts: after each job refresh, push new matches for saved searches; refresh every 30 minutes.
onJobsRefreshed(() => pushNewMatches());
setInterval(() => refreshJobs().catch(() => {}), 30 * 60 * 1000).unref();

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, '0.0.0.0', () => {
  const ai = aiStatus();
  console.log(`Driftwork API running on http://localhost:${PORT} (AI: ${ai.providerLabel} ${MODEL}, ${ai.live ? 'on' : 'offline, free fallbacks active'})`);
  getAllJobs(); // warm the job cache
});
