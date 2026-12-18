// Anthropic Claude provider (paid API credits; see "AI setup" in the README).
import Anthropic from "@anthropic-ai/sdk";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { AIError, OFFLINE } from "../errors.js";

export const name = "claude";
export const label = "Anthropic Claude";
// Haiku 5.5: the cheapest current Claude model. Set AI_MODEL=claude-opus-5-5 for the strongest.
export const defaultModel = "claude-haiku-5-5";
export const minimalPersonalData = false;

// Server-side refusal fallbacks are only accepted by some models.
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-opus-5", "claude-fable-5-2", "claude-fable-5-1", "claude-sonnet-5-5"]);

export function hasCredentials() {
  const env = process.env;
  if (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_PROFILE) return true;
  // `ant auth login` keeps its profile here.
  return existsSync(env.ANTHROPIC_CONFIG_DIR || join(env.XDG_CONFIG_HOME || join(homedir(), ".config"), "anthropic"));
}

let client;
const getClient = () => (client ||= new Anthropic());

export function toAIError(err) {
  if (err instanceof AIError) return err;
  if (err instanceof Anthropic.AuthenticationError || /credentials|api key|apiKey|authToken/i.test(err?.message || "")) return OFFLINE();
  if (err instanceof Anthropic.RateLimitError) return new AIError("AI rate limit reached. Wait a moment and retry.", 429);
  if (err instanceof Anthropic.BadRequestError) return new AIError(`AI request rejected: ${err.message}`, 400);
  if (err instanceof Anthropic.APIConnectionError) return new AIError("Could not reach the Claude API. Check your internet connection.", 503);
  if (err instanceof Anthropic.APIError) return new AIError(`AI service error (${err.status}).`, 502);
  return new AIError(err?.message || "Unknown AI error", 500);
}

async function createMessage(model, params, onText) {
  const fallback = FALLBACK_MODELS.has(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {};
  const body = { model, max_tokens: 16000, ...fallback, ...params };
  let response;
  try {
    if (onText) {
      const stream = getClient().beta.messages.stream(body);
      stream.on("text", onText);
      response = await stream.finalMessage();
    } else {
      response = await getClient().beta.messages.create(body);
    }
  } catch (err) {
    throw toAIError(err);
  }
  if (response.stop_reason === "refusal") throw new AIError("The AI declined this request. Try rephrasing it.", 422);
  return response;
}

export async function generateJSON({ model, system, prompt, schema, effort = "medium" }) {
  const response = await createMessage(model, {
    system,
    output_config: { effort, format: { type: "json_schema", schema } },
    messages: [{ role: "user", content: prompt }],
  });
  if (response.stop_reason === "max_tokens") throw new AIError("The AI response was cut off. Please try again.", 502);
  const text = response.content.find((b) => b.type === "text")?.text ?? "";
  try {
    return JSON.parse(text);
  } catch {
    throw new AIError("The AI returned an unexpected format. Please try again.", 502);
  }
}

export async function runToolLoop({ model, system, history, tools, runTool, maxRounds, onText }) {
  const messages = history.map((m) => ({ role: m.role, content: String(m.content) }));
  const claudeTools = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema }));
  let streamed = "";

  for (let round = 0; round <= maxRounds; round++) {
    let first = true;
    const turnText = onText && ((delta) => {
      if (first && streamed && !streamed.endsWith("\n")) {
        streamed += "\n\n";
        onText("\n\n");
      }
      first = false;
      streamed += delta;
      onText(delta);
    });
    const response = await createMessage(model, { system, tools: claudeTools, output_config: { effort: "medium" }, messages }, turnText);
    const toolUses = response.content.filter((b) => b.type === "tool_use");
    if (response.stop_reason !== "tool_use" || !toolUses.length) {
      const text = onText ? streamed.trim() : response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
      return { text, truncated: response.stop_reason === "max_tokens" };
    }
    if (round === maxRounds) break;
    messages.push({ role: "assistant", content: response.content });
    // Independent tool calls run in parallel; all results go back in ONE user message.
    const results = await Promise.all(
      toolUses.map(async (call) => {
        const out = await runTool(call.name, call.input || {});
        return { type: "tool_result", tool_use_id: call.id, content: out.content, ...(out.isError ? { is_error: true } : {}) };
      }),
    );
    messages.push({ role: "user", content: results });
  }
  return { text: "", exhausted: true };
}

export async function transcribe() {
  throw new AIError("Voice input needs the Gemini provider on this server. You can type your question instead.", 501);
}
