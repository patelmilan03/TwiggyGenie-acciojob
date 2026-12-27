import type { LanguageModelV4, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { APICallError, type UIMessage } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agreedToReplaceCart, agreedToSpend, confirmableIds } from "./confirmation-gate";
import { GenieError, parseError, serializeError } from "./errors";
import { createFallbackModel } from "./fallback-model";
import { ownKeySchema } from "./own-key";
import { buildInstructions } from "./prompt";
import { freeCandidates } from "./providers";
import { refusalOutput } from "./tool-output";

const SECRET = "sk-secret-123456";
const call = { prompt: [] };

function apiError(statusCode: number, responseBody = `bad key ${SECRET}`, responseHeaders = {}) {
  return new APICallError({ message: responseBody, url: "https://x", requestBodyValues: {}, statusCode, responseBody, responseHeaders });
}

function model(...outcomes: (Error | LanguageModelV4StreamPart[])[]) {
  let turn = 0;
  const doStream = vi.fn(async () => {
    const outcome = outcomes[Math.min(turn++, outcomes.length - 1)];
    if (outcome instanceof Error) throw outcome;
    return {
      stream: new ReadableStream<LanguageModelV4StreamPart>({
        start(controller) {
          outcome.forEach((part) => controller.enqueue(part));
          controller.close();
        },
      }),
    };
  });
  return { doStream, provider: "test", modelId: "test", specificationVersion: "v4", supportedUrls: {} } as unknown as LanguageModelV4 & {
    doStream: typeof doStream;
  };
}

const hello: LanguageModelV4StreamPart[] = [
  { type: "stream-start", warnings: [] },
  { type: "text-start", id: "1" },
  { type: "text-delta", id: "1", delta: "hello" },
  { type: "text-end", id: "1" },
];

async function text(stream: unknown) {
  let out = "";
  for await (const part of stream as AsyncIterable<LanguageModelV4StreamPart>) if (part.type === "text-delta") out += part.delta;
  return out;
}

beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe("fallback model", () => {
  it("moves to the next model on a rate limit and says who answered", async () => {
    const served: string[] = [];
    const chain = createFallbackModel(
      [
        { id: "gemini", model: model(apiError(429)) },
        { id: "groq", model: model(hello) },
      ],
      { onServed: (id) => served.push(id) },
    );
    expect(await text((await chain.doStream(call)).stream)).toBe("hello");
    expect(served).toEqual(["groq"]);
  });

  it("also moves on when the error arrives inside an open stream", async () => {
    const late = model([
      { type: "stream-start", warnings: [] },
      { type: "error", error: apiError(429) },
    ]);
    const chain = createFallbackModel([
      { id: "a", model: late },
      { id: "b", model: model(hello) },
    ]);
    expect(await text((await chain.doStream(call)).stream)).toBe("hello");
  });

  it("moves on when a model never starts answering", async () => {
    const silent = { ...model(hello), doStream: vi.fn(() => new Promise(() => {})) } as unknown as LanguageModelV4;
    const chain = createFallbackModel(
      [
        { id: "silent", model: silent },
        { id: "groq", model: model(hello) },
      ],
      { patienceMs: 10 },
    );
    expect(await text((await chain.doStream(call)).stream)).toBe("hello");
  });

  it("tries a model that doesn't exist only once an hour", async () => {
    const missing = model(apiError(404));
    const chain = createFallbackModel([
      { id: "missing", model: missing },
      { id: "groq", model: model(hello) },
    ]);
    await chain.doStream(call);
    await chain.doStream(call);
    expect(missing.doStream).toHaveBeenCalledTimes(1);
  });

  it("skips a limited model until its cooldown ends", async () => {
    let now = 0;
    const limited = model(apiError(429, "", { "retry-after": "30" }), hello);
    const chain = createFallbackModel(
      [
        { id: "a", model: limited },
        { id: "b", model: model(hello) },
      ],
      { now: () => now },
    );
    await chain.doStream(call);
    await chain.doStream(call);
    expect(limited.doStream).toHaveBeenCalledTimes(1);
    now = 31_000;
    await chain.doStream(call);
    expect(limited.doStream).toHaveBeenCalledTimes(2);
  });

  it("reports used-up tokens when every free model is limited", async () => {
    const chain = createFallbackModel([
      { id: "a", model: model(apiError(429)) },
      { id: "b", model: model(apiError(413)) },
    ]);
    await expect(chain.doStream(call)).rejects.toMatchObject({ code: "QUOTA_EXHAUSTED" });
  });

  it("logs which limit was reached, and nothing else the provider said", async () => {
    const chain = createFallbackModel([
      { id: "gemini", model: model(apiError(429, `{"message": "${SECRET}", "quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}`)) },
      { id: "groq", model: model(apiError(429, `Rate limit reached for ${SECRET} on tokens per minute (TPM)`)) },
    ]);
    await expect(chain.doStream(call)).rejects.toMatchObject({ code: "QUOTA_EXHAUSTED" });
    const logged = JSON.stringify(vi.mocked(console.warn).mock.calls);
    expect(logged).toContain("GenerateRequestsPerDayPerProjectPerModel-FreeTier");
    expect(logged).toContain("tokens per minute");
    expect(logged).not.toContain(SECRET);
  });

  it("never passes on or logs provider text, which can contain the key", async () => {
    const chain = createFallbackModel([{ id: "openai/x", model: model(apiError(401)) }], { ownKey: true });
    const error = await Promise.resolve(chain.doStream(call)).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "OWN_KEY_REJECTED" });
    const logged = JSON.stringify(vi.mocked(console.warn).mock.calls);
    expect(serializeError(error) + logged + String((error as Error).stack)).not.toContain(SECRET);
  });
});

describe("errors", () => {
  it("round-trips a safe error and hides any other", () => {
    expect(parseError(new Error(serializeError(new GenieError("QUOTA_EXHAUSTED"))))?.code).toBe("QUOTA_EXHAUSTED");
    expect(serializeError(new Error(SECRET))).not.toContain(SECRET);
    expect(parseError(new Error("network down"))?.code).toBe("INTERNAL");
  });
});

describe("model choice", () => {
  it("only offers models that have a key", () => {
    expect(freeCandidates({}).length).toBe(0);
    const ids = freeCandidates({ GROQ_API_KEY: "k" }).map((c) => c.id);
    expect(ids).toEqual(["groq/openai/gpt-oss-120b", "groq/openai/gpt-oss-20b"]);
    expect(freeCandidates({ GOOGLE_GENERATIVE_AI_API_KEY: "k", GROQ_API_KEY: "k" })[0].id).toMatch(/^google\//);
  });

  it("does not accept a server address or an unknown provider", () => {
    expect(ownKeySchema.safeParse({ provider: "custom", apiKey: "x".repeat(20) }).success).toBe(false);
    expect(ownKeySchema.parse({ provider: "groq", apiKey: "x".repeat(20), baseURL: "http://169.254.169.254" })).not.toHaveProperty("baseURL");
  });
});

describe("confirmation gate", () => {
  const user = (text: string) => ({ id: text, role: "user", parts: [{ type: "text", text }] }) as UIMessage;
  const tool = (output: unknown) =>
    ({
      id: "a",
      role: "assistant",
      parts: [{ type: "dynamic-tool", toolName: "preview_order", toolCallId: "1", state: "output-available", input: {}, output }],
    }) as UIMessage;

  it("allows an id only after the customer has replied to it", () => {
    const preview = tool({ structuredContent: { confirmation_id: "c1" } });
    expect(confirmableIds([user("biryani"), preview]).has("c1")).toBe(false);
    expect(confirmableIds([user("biryani"), preview, user("yes")]).has("c1")).toBe(true);
  });

  it("finds the second id of a high-value order", () => {
    const refused = tool(refusalOutput({ code: "SECOND_CONFIRMATION_REQUIRED", message: "Ask again", details: { confirmation_id: "c2" } }));
    expect(confirmableIds([user("yes"), refused, user("yes, go on")]).has("c2")).toBe(true);
  });
});

describe("spending above the budget", () => {
  const say = (role: "user" | "assistant", ...parts: unknown[]) => ({ id: role, role, parts }) as UIMessage;
  const words = (text: string) => say("user", { type: "text", text });
  const refused = say("assistant", { type: "dynamic-tool", state: "output-available", output: refusalOutput({ code: "OVER_BUDGET", message: "Too much", details: { total: 544 } }) });

  it("needs the customer to name the amount or answer a budget warning", () => {
    expect(agreedToSpend([words("make it two")], 500, 544)).toBe(false);
    expect(agreedToSpend([words("make it two")], 500, 400)).toBe(true);
    expect(agreedToSpend([words("biryani, up to ₹1,000")], 500, 1000)).toBe(true);
    expect(agreedToSpend([words("make it two"), refused], 500, 544)).toBe(false);
    expect(agreedToSpend([words("make it two"), refused, words("fine")], 500, 544)).toBe(true);
    expect(agreedToSpend([words("make it two"), refused, words("something cheaper")], 500, 10_000)).toBe(false);
  });
});

describe("replacing the cart", () => {
  const say = (role: "user" | "assistant", ...parts: unknown[]) => ({ id: role, role, parts }) as UIMessage;
  const words = (role: "user" | "assistant", text: string) => say(role, { type: "text", text });
  const conflict = say("assistant", { type: "dynamic-tool", state: "output-available", output: refusalOutput({ code: "CART_RESTAURANT_CONFLICT", message: "Ask" }) });

  it("needs an answer to the warning just before it", () => {
    expect(agreedToReplaceCart([words("user", "add rice")])).toBe(false);
    expect(agreedToReplaceCart([words("user", "add rice"), conflict])).toBe(false);
    expect(agreedToReplaceCart([words("user", "add rice"), conflict, words("user", "yes")])).toBe(true);
    const later = [words("user", "add rice"), conflict, words("user", "no"), words("assistant", "OK"), words("user", "a dosa")];
    expect(agreedToReplaceCart(later)).toBe(false);
  });
});

describe("instructions", () => {
  const customer = { city: "Pune", diet: "veg", allergens: [], budget: null };

  it("includes past orders only when there are some", () => {
    expect(buildInstructions(customer)).not.toContain("PAST ORDERS");
    const items = [{ dish_id: "D0001", name: "Dosa", quantity: 2, unit_price: 100, line_total: 200 }];
    const order = { restaurant: { restaurant_id: "R001", name: "Chaat Hub 1" }, items, placed_at: "2026-12-25T10:00:00.000Z" };
    expect(buildInstructions(customer, { recentOrders: [order] })).toContain("2026-12-25, Chaat Hub 1: 2 x Dosa (D0001)");
  });
});
