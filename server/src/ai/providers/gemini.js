// Google Gemini provider (free tier available: get a key at https://aistudio.google.com/apikey).
//
// Implements the two operations every AI feature needs:
//   generateJSON  – one request with a JSON schema (match, tailor, interview)
//   runToolLoop   – the Copilot's function-calling loop
import { ApiError, GoogleGenAI } from "@google/genai";
import { AIError, OFFLINE } from "../errors.js";

export const name = "gemini";
export const label = "Google Gemini";
// Flash-Lite: Google's fastest, most cost-effective current model, and on the free tier.
export const defaultModel = "gemini-3.5-flash-lite";
// Free tier: Google may use prompts to improve its products, so send less personal detail.
export const minimalPersonalData = process.env.GEMINI_PAID_TIER !== "true";

export const hasCredentials = () => Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);

let client;
function getClient() {
  if (!client) {
    client = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY,
      // Lets tests point the SDK at a local mock server.
      ...(process.env.GEMINI_BASE_URL ? { httpOptions: { baseUrl: process.env.GEMINI_BASE_URL } } : {}),
    });
  }
  return client;
}

// Gemini accepts a subset of JSON Schema; drop keywords it may reject.
function toGeminiSchema(schema) {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  if (!schema || typeof schema !== "object") return schema;
  const out = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === "additionalProperties") continue;
    out[key] = toGeminiSchema(value);
  }
  return out;
}

const toContents = (history) =>
  history.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: String(m.content) }] }));

function checkBlocked(response) {
  const reason = response.promptFeedback?.blockReason;
  const finish = response.candidates?.[0]?.finishReason;
  if (reason || finish === "SAFETY" || finish === "PROHIBITED_CONTENT" || finish === "BLOCKLIST") {
    throw new AIError("The AI declined this request. Try rephrasing it.", 422);
  }
}

export function toAIError(err) {
  if (err instanceof AIError) return err;
  const status = err instanceof ApiError ? err.status : err?.status;
  const message = String(err?.message || "");
  if (status === 401 || status === 403 || /API key not valid|API_KEY_INVALID|api key/i.test(message)) return OFFLINE();
  if (status === 429) {
    return new AIError("The free Gemini limit for this server has been reached for now. Please try again later.", 429);
  }
  if (status === 400) return new AIError(`AI request rejected: ${message.slice(0, 200)}`, 400);
  if (status >= 500) return new AIError("The Gemini service is busy right now. Please try again in a moment.", 503);
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|network/i.test(message)) {
    return new AIError("Could not reach the Gemini API. Check the server's internet connection.", 503);
  }
  return new AIError(message || "Unknown AI error", 500);
}

// Gemini returns 500/503 when it's overloaded; Google recommends retrying with a short backoff.
async function call(fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const status = err instanceof ApiError ? err.status : err?.status;
      // Log the upstream error (status and message only, never the key) so failures can be diagnosed.
      console.warn(`[gemini] ${status ?? "error"}: ${String(err?.message || err).replace(/key=[^&\s]+/g, "key=…").slice(0, 300)}`);
      if (status >= 500 && attempt < 2) {
        await new Promise((r) => setTimeout(r, 800 * 2 ** attempt + Math.random() * 400));
        continue;
      }
      throw toAIError(err);
    }
  }
}

export async function generateJSON({ model, system, prompt, schema }) {
  const response = await call(() =>
    getClient().models.generateContent({
      model,
      contents: prompt,
      config: { systemInstruction: system, responseMimeType: "application/json", responseJsonSchema: toGeminiSchema(schema) },
    }),
  );
  checkBlocked(response);
  if (response.candidates?.[0]?.finishReason === "MAX_TOKENS") {
    throw new AIError("The AI response was cut off. Please try again.", 502);
  }
  try {
    return JSON.parse(response.text ?? "");
  } catch {
    throw new AIError("The AI returned an unexpected format. Please try again.", 502);
  }
}

/** One model turn. With onText, streams text as it arrives; returns the same shape either way. */
async function generateTurn({ model, contents, config, onText }) {
  if (!onText) {
    const response = await call(() => getClient().models.generateContent({ model, contents, config }));
    checkBlocked(response);
    return {
      content: response.candidates?.[0]?.content,
      calls: response.functionCalls || [],
      text: response.text ?? "",
      finishReason: response.candidates?.[0]?.finishReason,
    };
  }
  // A stream can fail partway when Gemini is overloaded: retry while nothing has been shown yet.
  for (let attempt = 0; ; attempt++) {
    const stream = await call(() => getClient().models.generateContentStream({ model, contents, config }));
    const parts = [];
    const calls = [];
    let text = "";
    let finishReason;
    try {
      for await (const chunk of stream) {
        checkBlocked(chunk);
        const candidate = chunk.candidates?.[0];
        if (candidate?.finishReason) finishReason = candidate.finishReason;
        for (const part of candidate?.content?.parts || []) {
          parts.push(part);
          if (part.functionCall) calls.push(part.functionCall);
          else if (part.text && !part.thought) {
            text += part.text;
            onText(part.text);
          }
        }
      }
      return { content: { role: "model", parts }, calls, text, finishReason };
    } catch (err) {
      if (err instanceof AIError) throw err;
      const status = err instanceof ApiError ? err.status : err?.status;
      console.warn(`[gemini] stream ${status ?? "error"}: ${String(err?.message || err).replace(/key=[^&\s]+/g, "key=…").slice(0, 300)}`);
      if (status >= 500 && !text && attempt < 2) {
        await new Promise((r) => setTimeout(r, 800 * 2 ** attempt + Math.random() * 400));
        continue;
      }
      throw toAIError(err);
    }
  }
}

/**
 * Function-calling loop. `tools` are { name, description, schema }; `runTool(name, input)`
 * returns { content, isError }. With `onText(delta)` the reply streams.
 * Returns { text, truncated, exhausted }.
 */
export async function runToolLoop({ model, system, history, tools, runTool, maxRounds, onText }) {
  const contents = toContents(history);
  const functionDeclarations = tools.map((t) => ({
    name: t.name,
    description: t.description,
    ...(Object.keys(t.schema?.properties || {}).length ? { parametersJsonSchema: toGeminiSchema(t.schema) } : {}),
  }));

  let streamed = "";
  const emit = onText && ((delta) => {
    streamed += delta;
    onText(delta);
  });
  for (let round = 0; round <= maxRounds; round++) {
    // Separate text from earlier rounds (e.g. "Let me search…") from this round's text.
    let first = true;
    const turnText = emit && ((delta) => {
      if (first && streamed && !streamed.endsWith("\n")) emit("\n\n");
      first = false;
      emit(delta);
    });
    const turn = await generateTurn({ model, contents, config: { systemInstruction: system, tools: [{ functionDeclarations }] }, onText: turnText });
    const calls = turn.calls;
    if (!calls.length) {
      return { text: (emit ? streamed : turn.text).trim(), truncated: turn.finishReason === "MAX_TOKENS" };
    }
    if (round === maxRounds) break;

    // Keep the model's turn as-is (it can carry thought signatures), then answer every call in one turn.
    contents.push(turn.content);
    const parts = await Promise.all(
      calls.map(async (fc) => {
        const out = await runTool(fc.name, fc.args || {});
        return {
          functionResponse: { id: fc.id, name: fc.name, response: out.isError ? { error: out.content } : { result: out.content } },
        };
      }),
    );
    contents.push({ role: "user", parts });
  }
  return { text: "", exhausted: true };
}

/** Speech to text for voice input (Gemini understands audio). */
export async function transcribe({ model, audioBase64, mimeType }) {
  const response = await call(() =>
    getClient().models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType, data: audioBase64 } },
            { text: "Transcribe this voice message exactly, in its original language. Reply with only the transcript, no quotes or notes. If there is no speech, reply with nothing." },
          ],
        },
      ],
    }),
  );
  checkBlocked(response);
  return (response.text ?? "").trim();
}
