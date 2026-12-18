// Provider-neutral AI layer. Pick the provider with AI_PROVIDER (gemini | claude)
// and optionally the model with AI_MODEL. Gemini is the default: it has a free tier.
//
// Without working credentials the server runs in offline mode (see ai/offline.js).
import * as claude from "./providers/claude.js";
import * as gemini from "./providers/gemini.js";
import { AIError, OFFLINE, isOffline } from "./errors.js";

export { AIError, isOffline };

const PROVIDERS = { gemini, claude };
const requested = (process.env.AI_PROVIDER || "gemini").toLowerCase();
const provider = PROVIDERS[requested] || gemini;
if (!PROVIDERS[requested]) console.warn(`[ai] Unknown AI_PROVIDER "${requested}"; using gemini.`);

// AI_MODEL wins; CLAUDE_MODEL is still honoured for Claude (older .env files).
export const MODEL =
  process.env.AI_MODEL || (provider === claude && process.env.CLAUDE_MODEL) || provider.defaultModel;
export const PROVIDER = provider.name;
/** Send less personal detail (no name, no contact details) to this provider. */
export const MINIMAL_PERSONAL_DATA = provider.minimalPersonalData;

// After rejected credentials, don't retry for a minute.
const RETRY_AFTER_AUTH_FAILURE_MS = 60 * 1000;
let authFailedAt = 0;
let warned = false;

export function aiStatus() {
  const hasCredentials = provider.hasCredentials();
  const live = hasCredentials && Date.now() - authFailedAt >= RETRY_AFTER_AUTH_FAILURE_MS;
  return {
    live,
    provider: provider.name,
    providerLabel: provider.label,
    model: MODEL,
    minimalPersonalData: provider.minimalPersonalData,
    reason: live ? null : hasCredentials ? "invalid_credentials" : "no_credentials",
  };
}

function warnOnce() {
  if (warned) return;
  warned = true;
  const how = provider === gemini
    ? "set GEMINI_API_KEY in server/.env (free key: https://aistudio.google.com/apikey)"
    : "run `ant auth login` or set ANTHROPIC_API_KEY in server/.env";
  console.warn(`[ai] Offline mode: no working ${provider.label} credentials. To turn AI on, ${how}.`);
}

async function guarded(fn) {
  if (!aiStatus().live) {
    warnOnce();
    throw OFFLINE();
  }
  try {
    return await fn();
  } catch (err) {
    const e = provider.toAIError(err);
    if (isOffline(e)) {
      authFailedAt = Date.now();
      warnOnce();
    }
    throw e;
  }
}

/** One request that returns an object matching `schema`. */
export const generateJSON = ({ system, prompt, schema, effort }) =>
  guarded(() => provider.generateJSON({ model: MODEL, system, prompt, schema, effort }));

/** Tool-using loop for the Copilot. Pass onText(delta) to stream the reply. See providers/*.js. */
export const runToolLoop = ({ system, history, tools, runTool, maxRounds = 8, onText }) =>
  guarded(() => provider.runToolLoop({ model: MODEL, system, history, tools, runTool, maxRounds, onText }));

/** Speech to text (Gemini only). */
export const transcribe = ({ audioBase64, mimeType }) =>
  guarded(() => provider.transcribe({ model: MODEL, audioBase64, mimeType }));

export const toAIError = (err) => provider.toAIError(err);
