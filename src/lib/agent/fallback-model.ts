import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4StreamPart,
  LanguageModelV4StreamResult,
} from "@ai-sdk/provider";
import { APICallError } from "ai";
import { isRateLimit, limitOf, statusOf, toGenieError } from "./errors";

export type Candidate = { id: string; model: LanguageModelV4 };

type Options = {
  ownKey?: boolean;
  /** Called with the model that answered each step. */
  onServed?: (id: string) => void;
  /** Models to skip until a time in ms. Shared between requests on one server instance. */
  cooldowns?: Map<string, number>;
  now?: () => number;
  /** How long a model may take to start answering before the next one is tried. */
  patienceMs?: number;
};

const DEFAULT_COOLDOWN_MS = 60_000;
const MAX_COOLDOWN_MS = 60 * 60_000;
const NOT_FOUND = 404;
const PATIENCE_MS = 10_000;

class SlowModelError extends Error {}

/**
 * One model that tries several in order.
 *
 * It works on a single model call, not on the whole turn. When Gemini runs out
 * partway through, the next model receives the same prompt, including the tool
 * results so far, so finished tool calls such as add_to_cart are never repeated.
 */
export function createFallbackModel(candidates: Candidate[], options: Options = {}): LanguageModelV4 {
  const { ownKey = false, onServed, cooldowns = new Map<string, number>(), now = Date.now, patienceMs = PATIENCE_MS } = options;

  async function attempt<T>(call: (model: LanguageModelV4, signal: AbortSignal) => PromiseLike<T>, signal?: AbortSignal): Promise<T> {
    const failures: { model: string; error: unknown }[] = [];
    const ready = candidates.filter((c) => (cooldowns.get(c.id) ?? 0) <= now());
    // If everything is cooling down, try anyway: the limit may have reset early.
    for (const { id, model } of ready.length > 0 ? ready : candidates) {
      try {
        const result = await withPatience(call, model, patienceMs, signal);
        cooldowns.delete(id);
        onServed?.(id);
        return result;
      } catch (error) {
        if (signal?.aborted) throw error;
        failures.push({ model: id, error });
        console.warn(`[genie] ${id} skipped:`, error instanceof SlowModelError ? "too slow" : (statusOf(error) ?? "failed"), limitOf(error) ?? "");
        if (isRateLimit(error) || error instanceof SlowModelError) cooldowns.set(id, now() + cooldownFor(error));
        // A renamed or retired model won't come back soon, so don't pay for a failed call on every step.
        else if (statusOf(error) === NOT_FOUND) cooldowns.set(id, now() + MAX_COOLDOWN_MS);
      }
    }
    const failure = toGenieError(failures, ownKey);
    console.warn("[genie] every model failed", failure.code, failure.attempts.join(", "));
    throw failure;
  }

  return {
    specificationVersion: "v4",
    provider: "twiggy-fallback",
    modelId: candidates.map((c) => c.id).join(" > ") || "none",
    supportedUrls: {},
    doGenerate: (call: LanguageModelV4CallOptions) => attempt((m, abortSignal) => m.doGenerate({ ...call, abortSignal }), call.abortSignal),
    doStream: (call: LanguageModelV4CallOptions) =>
      attempt(async (m, abortSignal) => waitForContent(await m.doStream({ ...call, abortSignal })), call.abortSignal),
  };
}

/** Gives up on a model that hasn't started answering in time. Once it has started, it may take as long as it needs. */
async function withPatience<T>(
  call: (model: LanguageModelV4, signal: AbortSignal) => PromiseLike<T>,
  model: LanguageModelV4,
  patienceMs: number,
  signal?: AbortSignal,
): Promise<T> {
  const slow = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new SlowModelError());
      slow.abort();
    }, patienceMs);
  });
  try {
    return await Promise.race([call(model, signal ? AbortSignal.any([signal, slow.signal]) : slow.signal), tooSlow]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Some providers open the stream and only then report an error. Holding the
 * stream until real content arrives lets us still switch models in that case.
 */
async function waitForContent(result: LanguageModelV4StreamResult): Promise<LanguageModelV4StreamResult> {
  const reader = result.stream.getReader();
  const held: LanguageModelV4StreamPart[] = [];
  let ended = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      ended = true;
      break;
    }
    if (value.type === "error") {
      await reader.cancel().catch(() => {});
      throw value.error;
    }
    held.push(value);
    if (!["stream-start", "response-metadata", "ping", "raw"].includes(value.type)) break;
  }

  return {
    ...result,
    stream: new ReadableStream<LanguageModelV4StreamPart>({
      start(controller) {
        held.forEach((part) => controller.enqueue(part));
        if (ended) controller.close();
      },
      async pull(controller) {
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      },
      cancel: (reason) => reader.cancel(reason),
    }),
  };
}

function cooldownFor(error: unknown): number {
  const header = APICallError.isInstance(error) ? Number(error.responseHeaders?.["retry-after"]) : NaN;
  if (!Number.isFinite(header) || header <= 0) return DEFAULT_COOLDOWN_MS;
  return Math.min(header * 1000, MAX_COOLDOWN_MS);
}
