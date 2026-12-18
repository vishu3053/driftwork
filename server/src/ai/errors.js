// Errors shared by the AI providers and routes.

export class AIError extends Error {
  constructor(message, status = 500, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const OFFLINE_MESSAGE =
  'AI features are offline: this server has no working AI credentials. Job matching still works with keyword scoring, and the Copilot can still search jobs. To turn AI on, see "AI setup" in the README.';

/** No working credentials: routes fall back to the free offline features. */
export const OFFLINE = () => new AIError(OFFLINE_MESSAGE, 503, "ai_offline");
export const isOffline = (err) => err instanceof AIError && err.code === "ai_offline";
