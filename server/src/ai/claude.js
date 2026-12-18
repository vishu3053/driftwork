// Thin wrapper around the Anthropic SDK shared by every AI feature.
import Anthropic from "@anthropic-ai/sdk";

export const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";

// Server-side refusal fallbacks: if a safety classifier declines a request,
// the API re-runs it on a fallback model inside the same call. Only some
// models accept the "default" form, so we enable it just for those.
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-opus-5", "claude-fable-5-2", "claude-fable-5-1", "claude-sonnet-5-5"]);

let client;
function getClient() {
  // Created lazily so the server can start (and serve jobs) without credentials.
  // Credentials resolve from ANTHROPIC_API_KEY or an `ant auth login` profile.
  if (!client) client = new Anthropic();
  return client;
}

export class AIError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.status = status;
  }
}

/** Calls the Messages API with project defaults; throws AIError on refusals. */
export async function createMessage(params) {
  const fallback = FALLBACK_MODELS.has(MODEL)
    ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }
    : {};
  let response;
  try {
    response = await getClient().beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      ...fallback,
      ...params,
    });
  } catch (err) {
    throw toAIError(err);
  }
  if (response.stop_reason === "refusal") {
    throw new AIError("The AI declined this request. Try rephrasing it.", 422);
  }
  return response;
}

/** Same as createMessage but expects JSON matching `schema` and returns the parsed object. */
export async function createStructured({ schema, ...params }) {
  const response = await createMessage({
    ...params,
    output_config: { ...(params.output_config || {}), format: { type: "json_schema", schema } },
  });
  if (response.stop_reason === "max_tokens") {
    throw new AIError("The AI response was cut off. Please try again.", 502);
  }
  const text = response.content.find((b) => b.type === "text")?.text ?? "";
  try {
    return JSON.parse(text);
  } catch {
    throw new AIError("The AI returned an unexpected format. Please try again.", 502);
  }
}

export function toAIError(err) {
  if (err instanceof AIError) return err;
  if (err instanceof Anthropic.AuthenticationError || /credentials|api key|apiKey|authToken/i.test(err?.message || "")) {
    return new AIError(
      "Claude credentials are missing or invalid on the server. Run `ant auth login` or set ANTHROPIC_API_KEY in server/.env, then restart the server.",
      401,
    );
  }
  if (err instanceof Anthropic.RateLimitError) return new AIError("AI rate limit reached. Wait a moment and retry.", 429);
  if (err instanceof Anthropic.BadRequestError) return new AIError(`AI request rejected: ${err.message}`, 400);
  if (err instanceof Anthropic.APIConnectionError) return new AIError("Could not reach the Claude API. Check your internet connection.", 503);
  if (err instanceof Anthropic.APIError) return new AIError(`AI service error (${err.status}).`, 502);
  return new AIError(err?.message || "Unknown AI error", 500);
}

/** Compact, prompt-friendly view of a user profile. */
export function profileToText(profile = {}) {
  const lines = [
    profile.name && `Name: ${profile.name}`,
    profile.headline && `Headline: ${profile.headline}`,
    profile.experienceLevel && `Experience level: ${profile.experienceLevel}`,
    profile.skills?.length && `Skills: ${profile.skills.join(", ")}`,
    profile.preferredLocation && `Preferred location/time zone: ${profile.preferredLocation}`,
    profile.desiredSalary && `Desired salary: ${profile.desiredSalary}`,
    profile.resume && `Resume:\n${profile.resume}`,
  ].filter(Boolean);
  return lines.length ? lines.join("\n") : "The user has not filled in a profile yet.";
}

/** Compact view of a job for prompts. */
export function jobToText(job, { full = true } = {}) {
  return [
    `Job ID: ${job.id}`,
    `Title: ${job.title}`,
    `Company: ${job.company}`,
    `Category: ${job.category}`,
    `Type: ${job.jobType}`,
    `Location: ${job.location}`,
    job.salary && `Salary: ${job.salary}`,
    job.tags?.length && `Tags: ${job.tags.join(", ")}`,
    full ? `Description:\n${job.description}` : `Summary: ${job.description.slice(0, 600)}`,
  ]
    .filter(Boolean)
    .join("\n");
}
