import { createMCPClient } from "@ai-sdk/mcp";
import { convertToModelMessages, isStepCount, pruneMessages, streamText, type ToolSet, type UIMessage } from "ai";
import { CONFIRMATION_NEEDED, confirmableIds } from "./confirmation-gate";
import { GenieError } from "./errors";
import { type Candidate, createFallbackModel } from "./fallback-model";
import type { OwnKey } from "./own-key";
import { type Background, buildInstructions, type CustomerContext } from "./prompt";
import { freeCandidates, ownKeyCandidate } from "./providers";
import { refusalOutput } from "./tool-output";

const MAX_STEPS = 10;
const cooldowns = new Map<string, number>();

/** One model call within a reply. */
export type ModelCall = { model: string; inputTokens: number; outputTokens: number };
export type GenieMessage = UIMessage<{ latencyMs: number; calls: ModelCall[] }>;

type RunOptions = {
  messages: UIMessage[];
  customer: CustomerContext;
  background?: Background;
  mcpUrl: string;
  /** The customer's own MCP token. Genie has no wider access than an outside assistant. */
  mcpToken: string;
  mcpFetch?: (url: string | URL | Request, init?: RequestInit) => Promise<Response>;
  ownKey?: OwnKey;
  candidates?: Candidate[];
  abortSignal?: AbortSignal;
  onServed?: (modelId: string) => void;
};

export async function runGenie(options: RunOptions) {
  const { messages, ownKey, abortSignal, onServed } = options;
  const candidates = options.candidates ?? (ownKey ? [ownKeyCandidate(ownKey)] : freeCandidates());
  if (candidates.length === 0) throw new GenieError("MODEL_UNAVAILABLE", ["no model key is configured"]);

  const mcp = await createMCPClient({
    transport: {
      type: "http",
      url: options.mcpUrl,
      headers: { Authorization: `Bearer ${options.mcpToken}` },
      redirect: "error",
      fetch: options.mcpFetch,
    },
  });

  try {
    const tools = requireSeenPreview(await mcp.tools(), confirmableIds(messages));
    const result = streamText({
      model: createFallbackModel(candidates, { ownKey: Boolean(ownKey), onServed, cooldowns: ownKey ? undefined : cooldowns }),
      instructions: buildInstructions(options.customer, options.background),
      // Older tool results are dropped to stay inside small free token limits.
      // The cart lives on the server, so Genie can always look it up again.
      messages: pruneMessages({
        messages: await convertToModelMessages(messages, { tools, ignoreIncompleteToolCalls: true }),
        reasoning: "before-last-message",
        toolCalls: "before-last-8-messages",
      }),
      tools,
      stopWhen: isStepCount(MAX_STEPS),
      maxRetries: 0, // the fallback model decides what to do about failures
      providerOptions: {
        google: { thinkingConfig: { thinkingLevel: "low" } },
        groq: { reasoningEffort: "low" },
      },
      abortSignal,
      onError: () => {}, // reported to the customer through the stream, and logged by the fallback model
      onEnd: () => mcp.close(),
      onAbort: () => mcp.close(),
    });
    return { stream: result.stream, tools };
  } catch (error) {
    await mcp.close();
    throw error;
  }
}

function requireSeenPreview(tools: ToolSet, allowed: Set<string>): ToolSet {
  const place = tools.place_order;
  if (!place?.execute) return tools;
  const execute = place.execute;
  return {
    ...tools,
    place_order: {
      ...place,
      execute: async (input: { confirmation_id?: string }, context: Parameters<typeof execute>[1]) => {
        if (input.confirmation_id && allowed.has(input.confirmation_id)) return execute(input, context);
        return refusalOutput(CONFIRMATION_NEEDED);
      },
    },
  } as ToolSet;
}
