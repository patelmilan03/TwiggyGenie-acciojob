import { createMCPClient } from "@ai-sdk/mcp";
import { convertToModelMessages, isStepCount, pruneMessages, streamText, type ToolSet, type UIMessage } from "ai";
import { cannotCheck } from "@/lib/commerce/search";
import { uncheckableAllergies } from "./allergy";
import { agreedToReplaceCart, agreedToSpend, CONFIRMATION_NEEDED, confirmableIds, dishIdsIn, dishIdsShown, UNKNOWN_DISH } from "./confirmation-gate";
import { GenieError } from "./errors";
import { type Candidate, createFallbackModel } from "./fallback-model";
import type { OwnKey } from "./own-key";
import { type Background, buildInstructions, type CustomerContext } from "./prompt";
import { freeCandidates, ownKeyCandidate } from "./providers";
import { readToolOutput, type Refusal, refusalOutput } from "./tool-output";

const MAX_STEPS = 10;
/** Without these, a second search can't make a dish look safe. */
const FINDS_DISHES = new Set(["search_restaurants", "get_menu"]);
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
    const tools = guard(await mcp.tools(), options);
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

/**
 * The chat's own rules on top of the server's: no order without a seen preview,
 * no higher limit or emptied cart without the customer, no guessed dishes, and
 * no dish at all in a reply that has to say an allergy can't be checked.
 */
function guard(tools: ToolSet, { messages, customer: { budget }, background }: RunOptions): ToolSet {
  const { place_order: place, preview_order: preview, add_to_cart: add } = tools;
  if (!place?.execute || !preview?.execute || !add?.execute) throw new Error("The MCP server is missing an order tool");
  const { execute: placeOrder } = place;
  const { execute: previewOrder } = preview;
  const { execute: addToCart } = add;
  const allowed = confirmableIds(messages);
  // What tools return during this reply is added as it arrives.
  const shown = new Set([...dishIdsShown(messages), ...dishIdsIn(background)]);
  const latest = messages.findLast((m) => m.role === "user")?.parts.map((part) => (part.type === "text" ? part.text : "")).join(" ") ?? "";
  const allergies = uncheckableAllergies(latest);
  let unsafe: Refusal | undefined = allergies.length > 0 ? cannotCheck(allergies.join(", ")).toJSON() : undefined;
  const watched = Object.entries(tools).map(([name, tool]) => {
    const { execute } = tool;
    if (!execute) return [name, tool];
    const watch = async (input: unknown, context: Parameters<typeof execute>[1]) => {
      if (unsafe && FINDS_DISHES.has(name)) return refusalOutput(unsafe);
      const output: unknown = await execute(input, context);
      const { refusal } = readToolOutput(output);
      if (refusal?.code === "ALLERGEN_UNKNOWN") unsafe = refusal;
      dishIdsIn(output).forEach((id) => shown.add(id));
      return output;
    };
    return [name, { ...tool, execute: watch }];
  });
  return {
    ...Object.fromEntries(watched),
    place_order: {
      ...place,
      execute: async (input: { confirmation_id?: string }, context: Parameters<typeof placeOrder>[1]) => {
        if (input.confirmation_id && allowed.has(input.confirmation_id)) return placeOrder(input, context);
        return refusalOutput(CONFIRMATION_NEEDED);
      },
    },
    add_to_cart: {
      ...add,
      // Without replace_cart the server keeps the cart and answers with a refusal that Genie passes on.
      execute: async (input: { dish_id?: string; quantity?: number; replace_cart?: boolean }, context: Parameters<typeof addToCart>[1]) => {
        if (unsafe && input.quantity !== 0) return refusalOutput(unsafe);
        if (input.dish_id && !shown.has(input.dish_id)) return refusalOutput(UNKNOWN_DISH);
        return addToCart(input.replace_cart && !agreedToReplaceCart(messages) ? { ...input, replace_cart: false } : input, context);
      },
    },
    preview_order: {
      ...preview,
      execute: async (input: { max_total?: number }, context: Parameters<typeof previewOrder>[1]) => {
        const raised = budget && input.max_total && !agreedToSpend(messages, budget, input.max_total);
        // With the usual budget the server refuses by itself, and says by how much the order is over.
        return previewOrder(raised ? { ...input, max_total: budget } : input, context);
      },
    },
  } as ToolSet;
}
