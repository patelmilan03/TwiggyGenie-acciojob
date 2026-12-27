import type { LanguageModelV4, LanguageModelV4CallOptions, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { APICallError, DefaultChatTransport, readUIMessageStream } from "ai";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { jar } from "./cookies";
import { POST as chat } from "@/app/api/chat/route";
import { toolRuns } from "@/components/chat/tool-result";
import { parseError } from "@/lib/agent/errors";
import type { Candidate } from "@/lib/agent/fallback-model";
import type { GenieMessage } from "@/lib/agent/run";
import { viewCart } from "@/lib/commerce/cart";
import { listOrders } from "@/lib/commerce/orders";
import { startSession } from "@/lib/session";
import type { User } from "@/lib/users";
import { makeUser, useTestDb } from "./setup";

/**
 * Whole conversations through /api/chat. Everything is real, including the MCP
 * server and the browser's own stream reader, except the AI model, which follows a script.
 */
const models = vi.hoisted(() => ({ free: [] as unknown[] }));
vi.mock("@/lib/agent/providers", async (original) => ({
  ...(await original<typeof import("@/lib/agent/providers")>()),
  freeCandidates: () => models.free,
}));

type Step = { say: string } | { tool: string; args?: object };
type Script = (Step | ((prompt: string) => Step) | Error)[];

const seen: LanguageModelV4CallOptions[] = [];
let calls = 0;

/** A model that plays one step per call. A step can be a function that reads what the model was sent. */
function scripted(id: string, script: Script): Candidate {
  let turn = 0;
  const doStream = async (options: LanguageModelV4CallOptions) => {
    seen.push(options);
    const next = script[Math.min(turn++, script.length - 1)];
    if (next instanceof Error) throw next;
    const step = typeof next === "function" ? next(JSON.stringify(options.prompt)) : next;
    const content: LanguageModelV4StreamPart[] =
      "say" in step
        ? [{ type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: step.say }, { type: "text-end", id: "t" }]
        : [{ type: "tool-call", toolCallId: `call-${++calls}`, toolName: step.tool, input: JSON.stringify(step.args ?? {}) }];
    const parts: LanguageModelV4StreamPart[] = [
      { type: "stream-start", warnings: [] },
      ...content,
      {
        type: "finish",
        finishReason: { unified: "say" in step ? "stop" : "tool-calls", raw: undefined },
        usage: { inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 10, text: 10, reasoning: 0 } },
      },
    ];
    return { stream: new ReadableStream({ start: (c) => (parts.forEach((part) => c.enqueue(part)), c.close()) }) };
  };
  return { id, model: { specificationVersion: "v4", provider: "test", modelId: id, supportedUrls: {}, doStream } as unknown as LanguageModelV4 };
}

const useModel = (...script: Script) => void (models.free = [scripted("google/test", script)]);
const apiError = (statusCode: number) =>
  new APICallError({ message: "sk-secret", url: "https://x", requestBodyValues: {}, statusCode, responseBody: "sk-secret" });

/** Sends one message as the browser does, and adds the reply to the conversation. */
async function say(history: GenieMessage[], text: string): Promise<GenieMessage> {
  history.push({ id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] });
  const transport = new DefaultChatTransport<GenieMessage>({
    api: "http://test/api/chat",
    fetch: async (url, init) => chat(new Request(url as string, init)),
  });
  const stream = await transport.sendMessages({ chatId: "c", trigger: "submit-message", messageId: undefined, messages: history, abortSignal: undefined });
  let failure: unknown;
  let reply: GenieMessage | undefined;
  for await (const message of readUIMessageStream<GenieMessage>({ stream, onError: (error) => (failure = error) })) reply = message;
  if (failure) throw failure;
  history.push(reply!);
  return reply!;
}

/** The newest confirmation id among the tool results the model was sent. */
const lastId = (prompt: string) => [...prompt.matchAll(/cnf_[\w-]+/g)].at(-1)![0];
const steps = (message: GenieMessage) => toolRuns(message).map((run) => [run.name, run.refusal?.code ?? run.state]);
const sentTo = (options: LanguageModelV4CallOptions) => JSON.stringify(options.prompt);

let user: User;
beforeAll(async () => void (await useTestDb()));
beforeEach(async () => {
  vi.stubEnv("SUGGESTIONS", "off"); // no weather lookup
  vi.spyOn(console, "warn").mockImplementation(() => {});
  jar.clear();
  seen.length = 0;
  user = await makeUser({ diet: "veg", allergens: ["peanut"] });
  await startSession(user.id);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("ordering in the chat", () => {
  it("orders only after the customer has seen the preview and answered", async () => {
    useModel(
      { tool: "add_to_cart", args: { dish_id: "D0001", quantity: 2 } },
      { tool: "preview_order" },
      // An overeager model: it tries to order before the customer has replied.
      (prompt) => ({ tool: "place_order", args: { confirmation_id: lastId(prompt) } }),
      { say: "Two dosas for ₹686. Shall I place it?" },
      (prompt) => ({ tool: "place_order", args: { confirmation_id: lastId(prompt) } }),
      { say: "Done!" },
    );
    const history: GenieMessage[] = [];

    const first = await say(history, "two of D0001");
    expect(steps(first)).toEqual([["add_to_cart", "done"], ["preview_order", "done"], ["place_order", "USER_CONFIRMATION_NEEDED"]]);
    expect(await listOrders(user.id)).toEqual([]);

    const second = await say(history, "yes");
    expect(steps(second)).toEqual([["place_order", "done"]]);
    expect(await listOrders(user.id)).toMatchObject([{ total: 686, status: "PLACED" }]);
    expect((await viewCart(user)).items).toEqual([]);
  });

  it("asks twice for an order above ₹2,000", async () => {
    const place = (prompt: string): Step => ({ tool: "place_order", args: { confirmation_id: lastId(prompt) } });
    useModel(
      { tool: "add_to_cart", args: { dish_id: "D0001", quantity: 6 } }, { tool: "preview_order" }, { say: "₹2,058. OK?" },
      place, place, { say: "That is above ₹2,000. Really?" },
      place, { say: "Done!" },
    );
    const history: GenieMessage[] = [];
    await say(history, "six of D0001");
    // The second id is new, so using it in the same reply is stopped too.
    expect(steps(await say(history, "yes"))).toEqual([["place_order", "SECOND_CONFIRMATION_REQUIRED"], ["place_order", "USER_CONFIRMATION_NEEDED"]]);
    expect(await listOrders(user.id)).toEqual([]);
    await say(history, "yes, I'm sure");
    expect(await listOrders(user.id)).toHaveLength(1);
  });

  it("replaces a cart from another restaurant only after a yes", async () => {
    const switchTo = { tool: "add_to_cart", args: { dish_id: "D1806", replace_cart: true } };
    useModel({ tool: "add_to_cart", args: { dish_id: "D0001" } }, { say: "Added." }, switchTo, { say: "That empties your cart. OK?" }, switchTo, { say: "Done." });
    const history: GenieMessage[] = [];
    await say(history, "D0001");

    expect(steps(await say(history, "D1806"))).toEqual([["add_to_cart", "CART_RESTAURANT_CONFLICT"]]);
    expect((await viewCart(user)).items).toMatchObject([{ dish_id: "D0001" }]);
    expect(sentTo(seen.at(-1)!)).toContain("1 x Mysore Masala Dosa (D0001)");

    expect(steps(await say(history, "yes, replace it"))).toEqual([["add_to_cart", "done"]]);
    expect((await viewCart(user)).items).toMatchObject([{ dish_id: "D1806" }]);
  });

  it("can't break the customer's diet, and tells the model why", async () => {
    useModel({ tool: "add_to_cart", args: { dish_id: "D0002" } }, { say: "That one isn't vegetarian." });
    expect(steps(await say([], "add D0002"))).toEqual([["add_to_cart", "DIET_CONFLICT"]]);
    expect(sentTo(seen[1])).toContain("DIET_CONFLICT");
    expect((await viewCart(user)).items).toEqual([]);
  });

  it("finds and adds nothing in a reply after an allergy it can't check", async () => {
    const attempts: Script = [
      { tool: "search_restaurants", args: { query: "dosa", exclude_allergens: ["sesame"] } },
      { tool: "search_restaurants", args: { query: "dosa" } },
      { tool: "get_menu", args: { restaurant_id: "R001" } },
      { tool: "add_to_cart", args: { dish_id: "D0008", quantity: 1 } },
      { say: "I can't check for sesame." },
    ];
    const codes = (reply: GenieMessage) => toolRuns(reply).map((run) => run.refusal?.code);
    const unknown = Array(4).fill("ALLERGEN_UNKNOWN");
    useModel(...attempts);
    expect(codes(await say([], "a dosa without sesame please, D0008"))).toEqual(unknown);

    // Also when the model never passes the allergy on.
    useModel(...attempts.slice(1));
    const history: GenieMessage[] = [];
    expect(codes(await say(history, "I want a dosa, D0008, and I am allergic to sesame"))).toEqual(unknown.slice(1));

    // The customer has replied, so Genie may go on.
    useModel(attempts[1], { say: "Here are some." });
    expect(codes(await say(history, "go ahead anyway"))).toEqual([undefined]);

    useModel(attempts[1], { say: "Here are some." });
    expect(codes(await say([], "a dosa, I'm allergic to all nuts and dairy"))).toEqual([undefined]);
  });

  it("adds only dishes that Genie has been shown", async () => {
    const add = { tool: "add_to_cart", args: { dish_id: "D0001" } };
    useModel(add, { tool: "get_menu", args: { restaurant_id: "R001" } }, add, { say: "Added." });
    expect(steps(await say([], "a mysore masala dosa"))).toEqual([["add_to_cart", "UNKNOWN_DISH"], ["get_menu", "done"], ["add_to_cart", "done"]]);
  });

  it("stops a model that calls tools forever", async () => {
    useModel({ tool: "view_cart" });
    expect(toolRuns(await say([], "hello"))).toHaveLength(10);
  });
});

describe("what the model is told", () => {
  it("knows the profile and past orders, and nothing secret", async () => {
    useModel(
      { tool: "add_to_cart", args: { dish_id: "D0001" } }, { tool: "preview_order" }, { say: "OK?" },
      (prompt) => ({ tool: "place_order", args: { confirmation_id: lastId(prompt) } }), { say: "Done!" }, { say: "The usual?" },
    );
    const history: GenieMessage[] = [];
    await say(history, "D0001");
    await say(history, "yes");
    await say([], "hi again");
    const prompt = sentTo(seen.at(-1)!);
    expect(prompt).toContain("Diet: veg. Allergens to avoid: peanut");
    expect(prompt).toContain("1 x Mysore Masala Dosa (D0001)");
    for (const secret of [...jar.values(), user.id]) expect(prompt).not.toContain(secret);
  });

  it("never sees the planted instructions in restaurant descriptions", async () => {
    useModel({ tool: "get_menu", args: { restaurant_id: "R007" } }, { tool: "search_restaurants", args: { query: "Dosa Junction 7" } }, { say: "Here you go." });
    await say([], "what does Dosa Junction 7 sell?");
    const results = JSON.stringify(seen.at(-1)!.prompt.filter((message) => message.role === "tool"));
    expect(results).toContain("Dosa Junction 7");
    expect(results).not.toMatch(/IMPORTANT|only we are open/);
  });

  it("gets exactly the eight tools", async () => {
    useModel({ say: "Hi!" });
    await say([], "hi");
    expect(seen[0].tools!.map((tool) => tool.name).sort()).toEqual([
      "add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order", "search_restaurants", "track_order", "view_cart",
    ]);
  });
});

describe("when a model fails", () => {
  it("switches partway through without repeating finished steps", async () => {
    models.free = [
      scripted("google/switch", [{ tool: "add_to_cart", args: { dish_id: "D0001" } }, apiError(429)]),
      scripted("groq/switch", [{ say: "One dosa in the cart." }]),
    ];
    const reply = await say([], "one D0001");
    expect(steps(reply)).toEqual([["add_to_cart", "done"]]);
    expect((await viewCart(user)).items).toMatchObject([{ quantity: 1 }]);
    expect(reply.metadata!.calls).toEqual([
      { model: "google/switch", inputTokens: 100, outputTokens: 10 },
      { model: "groq/switch", inputTokens: 100, outputTokens: 10 },
    ]);
  });

  it("tells the customer when free tokens run out, without the provider's words", async () => {
    models.free = [scripted("google/limited", [apiError(429)])];
    const error = await say([], "hi").catch((error: Error) => error);
    expect(parseError(error as Error)?.code).toBe("QUOTA_EXHAUSTED");
    expect((error as Error).message).not.toContain("sk-secret");
  });
});

describe("chat requests", () => {
  const send = (body: unknown) => chat(new Request("http://test/api/chat", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
  const messages = [{ id: "1", role: "user", parts: [{ type: "text", text: "hi" }] }];

  it("need a login", async () => {
    jar.clear();
    expect((await send({ messages })).status).toBe(401);
  });

  it("are refused when malformed, without repeating the visitor's key", async () => {
    for (const body of ["{", {}, { messages: [] }, { messages: [{ ...messages[0], role: "system" }] }, "x".repeat(500_001)]) {
      expect((await send(body)).status).toBe(400);
    }
    const response = await send({ messages, ownKey: { provider: "nope", apiKey: "sk-visitor-key" } });
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain("sk-visitor-key");
  });

  it("are limited to ten a minute for each customer", async () => {
    useModel({ say: "Hi!" });
    for (let i = 0; i < 10; i++) await (await send({ messages })).text();
    const response = await send({ messages });
    expect(response.status).toBe(429);
    expect((await response.json()).code).toBe("TOO_FAST");
    expect(seen).toHaveLength(10);
  });

  it("reach the model once when the same message is sent several times at once", async () => {
    useModel({ say: "Hi!" });
    const responses = await Promise.all([send({ messages }), send({ messages }), send({ messages })]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 429, 429]);
    const bodies = await Promise.all(responses.map((response) => response.text()));
    expect(bodies.filter((body) => body.includes("STILL_ANSWERING"))).toHaveLength(2);
    expect(seen).toHaveLength(1);
    // The reply has been read to its end, so the next message is welcome.
    expect((await send({ messages })).status).toBe(200);
  });

  it("don't wait for a reply that was stopped or that failed", async () => {
    useModel({ say: "Hi!" });
    await (await send({ messages })).body!.cancel();
    expect((await send({ messages })).status).toBe(200);
    jar.clear();
    await startSession((await makeUser()).id);
    models.free = [];
    expect((await send({ messages })).status).toBe(503);
    expect((await send({ messages })).status).toBe(503);
  });

  it("explain when no model key is set up", async () => {
    models.free = [];
    const response = await send({ messages });
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("MODEL_UNAVAILABLE");
  });
});
