import { APICallError } from "ai";

export type GenieErrorCode =
  | "QUOTA_EXHAUSTED" // our free models are all out of tokens
  | "OWN_KEY_REJECTED" // the visitor's own key was refused
  | "OWN_KEY_QUOTA" // the visitor's own key is out of quota
  | "MODEL_UNAVAILABLE" // provider outage, unknown model, or no key configured
  | "STILL_ANSWERING" // the customer's last message has no full reply yet
  | "TOO_FAST" // too many messages in a minute
  | "INTERNAL";

const MESSAGES: Record<GenieErrorCode, string> = {
  QUOTA_EXHAUSTED:
    "Genie is out of free AI tokens for now. Add your own API key to keep chatting, or try again in a little while. Your cart is safe.",
  OWN_KEY_REJECTED:
    "That API key was not accepted. Check the key and that it matches the provider you picked.",
  OWN_KEY_QUOTA:
    "Your API key has hit its limit. Wait a little, or switch to another key or provider.",
  MODEL_UNAVAILABLE:
    "Genie can't reach its AI model right now. Try again in a moment, or add your own API key.",
  STILL_ANSWERING: "Genie is still answering your last message. Give it a moment, then try again.",
  TOO_FAST: "That's a lot of messages. Wait a minute, then try again.",
  INTERNAL: "Something went wrong on our side. Your cart is safe, so please try again.",
};

/** An error that is safe to show: it never contains text from a provider. */
export class GenieError extends Error {
  constructor(
    readonly code: GenieErrorCode,
    readonly attempts: string[] = [],
  ) {
    super(MESSAGES[code]);
    this.name = "GenieError";
  }
}

export function statusOf(error: unknown): number | undefined {
  return APICallError.isInstance(error) ? error.statusCode : undefined;
}

export function isRateLimit(error: unknown): boolean {
  return statusOf(error) === 429;
}

/**
 * Which limit was reached, such as "GenerateRequestsPerDayPerProjectPerModel-FreeTier"
 * from Gemini or "tokens per minute" from Groq. Only these fixed words are kept, for the log.
 */
export function limitOf(error: unknown): string | undefined {
  const body = APICallError.isInstance(error) ? (error.responseBody ?? "") : "";
  return body.match(/"quotaId":\s*"([A-Za-z-]{1,100})"/)?.[1] ?? body.match(/\b(?:requests|tokens) per (?:minute|day)\b/)?.[0];
}

/** Groq answers 413 when one request is larger than the per-minute token limit. */
export function isOutOfTokens(error: unknown): boolean {
  return isRateLimit(error) || statusOf(error) === 413;
}

function isKeyProblem(error: unknown): boolean {
  if (!APICallError.isInstance(error)) return false;
  if (error.statusCode === 401 || error.statusCode === 403) return true;
  // Gemini reports a malformed key as 400.
  return error.statusCode === 400 && /api.?key/i.test(error.responseBody ?? "");
}

/** Turns provider failures into one safe error. Provider text is dropped because it can echo a key. */
export function toGenieError(failures: { model: string; error: unknown }[], ownKey: boolean): GenieError {
  const attempts = failures.map(({ model, error }) => `${model}: ${statusOf(error) ?? "failed"}`);
  const any = (test: (error: unknown) => boolean) => failures.some((f) => test(f.error));

  if (ownKey) {
    if (any(isKeyProblem)) return new GenieError("OWN_KEY_REJECTED", attempts);
    if (any(isOutOfTokens)) return new GenieError("OWN_KEY_QUOTA", attempts);
    return new GenieError("MODEL_UNAVAILABLE", attempts);
  }
  return new GenieError(any(isOutOfTokens) ? "QUOTA_EXHAUSTED" : "MODEL_UNAVAILABLE", attempts);
}

/** Text for the stream's error part. The browser parses it back into a code and message. */
export function serializeError(error: unknown): string {
  const safe = error instanceof GenieError ? error : new GenieError("INTERNAL");
  return JSON.stringify({ code: safe.code, message: safe.message });
}

export function parseError(error: Error | undefined): { code: GenieErrorCode; message: string } | undefined {
  if (!error) return undefined;
  try {
    const parsed = JSON.parse(error.message);
    if (typeof parsed?.code === "string" && parsed.code in MESSAGES) return parsed;
  } catch {
    // Not one of ours, for example a dropped connection.
  }
  return { code: "INTERNAL", message: MESSAGES.INTERNAL };
}

/** Whether another API key would help. */
export const isKeyWorthTrying = (code: GenieErrorCode) => !["STILL_ANSWERING", "TOO_FAST", "INTERNAL"].includes(code);
