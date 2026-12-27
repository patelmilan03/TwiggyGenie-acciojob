import { createUIMessageStreamResponse, toUIMessageStream, type UIMessage } from "ai";
import { z } from "zod";
import { POST as handleMcp } from "@/app/mcp/route";
import { GenieError, serializeError } from "@/lib/agent/errors";
import { ownKeySchema } from "@/lib/agent/own-key";
import { type GenieMessage, type ModelCall, runGenie } from "@/lib/agent/run";
import { viewCart } from "@/lib/commerce/cart";
import { listOrders } from "@/lib/commerce/orders";
import { momentIn } from "@/lib/moment";
import { rateLimit, takeTurn } from "@/lib/rate-limit";
import { currentUser, sessionToken } from "@/lib/session";

export const maxDuration = 120;

const MAX_BODY_CHARS = 500_000;
const MAX_MESSAGES = 30;
const PAST_ORDERS = 3;
const MESSAGES_PER_MINUTE = 10;
/** As long as a reply can run, so a second one can't start beside it. */
const MAX_TURN_SECONDS = maxDuration;

const bodySchema = z.object({
  messages: z
    .array(z.looseObject({ id: z.string(), role: z.enum(["user", "assistant"]), parts: z.array(z.looseObject({ type: z.string() })) }))
    .min(1),
  ownKey: ownKeySchema.optional(),
});

export async function POST(request: Request) {
  const [customer, token] = [await currentUser(), await sessionToken()];
  if (!customer || !token) {
    return Response.json({ error: { code: "UNAUTHENTICATED", message: "Please log in to chat with Genie." } }, { status: 401 });
  }

  const raw = await request.text();
  const parsed = raw.length <= MAX_BODY_CHARS ? bodySchema.safeParse(safeJson(raw)) : undefined;
  if (!parsed?.success) {
    // Validation details are left out because they could repeat the visitor's key.
    return Response.json({ error: { code: "INVALID_INPUT", message: "That message couldn't be read. Start a new chat and try again." } }, { status: 400 });
  }

  // Both checks come before the model, so a repeated send costs no tokens.
  const endTurn = await takeTurn(`chat-turn:${customer.id}`, MAX_TURN_SECONDS);
  if (!endTurn) return refuse("STILL_ANSWERING", 429);
  try {
    await rateLimit(`chat:${customer.id}`, MESSAGES_PER_MINUTE, 60);
  } catch {
    await endTurn();
    return refuse("TOO_FAST", 429);
  }

  const startedAt = Date.now();
  const calls: ModelCall[] = [];
  let model = "";
  try {
    const [moment, cart, recentOrders] = await Promise.all([momentIn(customer.city), viewCart(customer), listOrders(customer.id, PAST_ORDERS)]);
    const result = await runGenie({
      messages: recent(parsed.data.messages as unknown as UIMessage[]),
      customer,
      background: { weather: moment?.weather, cart, recentOrders },
      mcpToken: token,
      mcpUrl: new URL("/mcp", request.url).href,
      // Same MCP protocol, auth and checks as an outside assistant, without a second trip over the network.
      mcpFetch: async (url, init) => (init?.method === "POST" ? handleMcp(new Request(url, init)) : new Response(null, { status: 405 })),
      ownKey: parsed.data.ownKey,
      abortSignal: request.signal,
      onServed: (id) => {
        model = id;
      },
    });
    return createUIMessageStreamResponse({
      stream: toUIMessageStream<typeof result.tools, GenieMessage>({
        stream: result.stream,
        sendReasoning: false,
        onError: serializeError,
        messageMetadata: ({ part }) => {
          if (part.type === "finish-step") {
            calls.push({ model, inputTokens: part.usage.inputTokens ?? 0, outputTokens: part.usage.outputTokens ?? 0 });
          }
          return part.type === "finish" ? { latencyMs: Date.now() - startedAt, calls } : undefined;
        },
      }).pipeThrough(new TransformStream(whenOver(endTurn))),
    });
  } catch (error) {
    await endTurn();
    if (!(error instanceof GenieError)) console.error("[genie] chat failed", error instanceof Error ? error.message : "unknown");
    return new Response(serializeError(error), { status: 503 });
  }
}

/** Runs when a stream has been read to its end, or when the browser stopped reading it. */
const whenOver = (run: () => Promise<void>) => ({ flush: run, cancel: run });

const refuse = (code: "STILL_ANSWERING" | "TOO_FAST", status: number) => new Response(serializeError(new GenieError(code)), { status });

/** Keeps the latest messages, starting from one the customer wrote. */
function recent(messages: UIMessage[]): UIMessage[] {
  const tail = messages.slice(-MAX_MESSAGES);
  const firstUser = tail.findIndex((m) => m.role === "user");
  return firstUser > 0 ? tail.slice(firstUser) : tail;
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}
