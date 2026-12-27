import type { UIMessage } from "ai";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Result, costOf, summarize } from "../evals/report";
import { ApiError, api, messageOf } from "@/components/api";
import { indianTime, label, rupees } from "@/components/format";
import { Message } from "@/components/chat/message";
import { RichText } from "@/components/chat/rich-text";
import { readTab, writeTab } from "@/components/chat/storage";
import { describe as describeRun, toToolRun } from "@/components/chat/tool-result";
import { VegMark } from "@/components/veg-mark";
import { refusalOutput } from "@/lib/agent/tool-output";
import type { GenieMessage } from "@/lib/agent/run";
import type { ToolName } from "@/lib/contracts";

afterEach(() => void vi.unstubAllGlobals());

type Part = UIMessage["parts"][number];
const tool = (toolName: ToolName, output: unknown, state = "output-available") =>
  ({ type: "dynamic-tool", toolName, toolCallId: toolName, state, input: {}, output }) as unknown as Part;
const done = (name: ToolName, data: object) => tool(name, { structuredContent: data });
const refused = (name: ToolName, code: string, details = {}) => tool(name, refusalOutput({ code, message: "For the model", details }));
const line = (part: Part) => describeRun(toToolRun(part)!);

const restaurant = { restaurant_id: "R001", name: "Chaat Hub 1" };
const items = [{ dish_id: "D0001", name: "Dosa", quantity: 2, unit_price: 343, line_total: 686 }];
const preview = { confirmation_id: "cnf_1", restaurant, items, total: 686, eta_minutes: 25, address: "1 MG Road", warnings: ["Fish Curry is only for your friends."] };
const order = { order_id: "ord_1", status: "PLACED", restaurant, items, total: 686, history: [], can_cancel: true, placed_at: "2026-12-26T07:00:00Z", eta_minutes: 25, address: "1 MG Road" };

describe("formatting", () => {
  it("groups rupees the Indian way", () => {
    expect(rupees(343)).toBe("₹343");
    expect(rupees(123456)).toBe("₹1,23,456");
  });

  it("shows labels and Indian time", () => {
    expect(label("tree_nut")).toBe("tree nut");
    expect(indianTime("2026-12-26T20:00:00Z")).toMatch(/27 Dec.*1:30/);
  });
});

describe("steps shown in the chat", () => {
  it.each([
    [tool("view_cart", undefined, "input-available"), "Checking the cart"],
    [tool("view_cart", undefined, "output-error"), "This step didn't go through."],
    [done("search_restaurants", { total_restaurants: 1 }), "Found 1 open restaurant"],
    [done("search_restaurants", { total_restaurants: 4 }), "Found 4 open restaurants"],
    [done("search_restaurants", { total_restaurants: 0, no_match_reason: "All closed" }), "All closed"],
    [done("get_menu", { restaurant }), "Read the menu of Chaat Hub 1"],
    [done("add_to_cart", { items, total: 686 }), "Cart has 2 items, ₹686"],
    [done("view_cart", { items: [], total: 0 }), "The cart is empty"],
    [done("preview_order", preview), "Priced the order at ₹686"],
    [done("place_order", order), "Placed the order for ₹686"],
    [done("track_order", { ...order, status: "OUT_FOR_DELIVERY" }), "Out for delivery"],
    [refused("place_order", "USER_CONFIRMATION_NEEDED"), "Waiting for your yes before ordering"],
    [refused("preview_order", "OVER_BUDGET"), "The order is over your budget"],
    [refused("add_to_cart", "CART_RESTAURANT_CONFLICT"), "Your cart is from another restaurant, so nothing changed"],
    [tool("view_cart", { isError: true, content: [{ type: "text", text: "zod says no" }] }), "The request wasn't valid, so nothing changed."],
  ])("%#: %s", (part, expected) => expect(line(part)).toBe(expected));

  it("ignores parts that aren't tools", () => expect(toToolRun({ type: "text", text: "hi" })).toBeNull());
});

describe("chat messages", () => {
  const show = (parts: Part[], options: { last?: boolean; working?: boolean } = {}) =>
    renderToStaticMarkup(
      <Message message={{ id: "1", role: "assistant", parts } as GenieMessage} last={options.last ?? true} working={options.working ?? false} onAnswer={() => {}} />,
    );

  it("offers the order button only on the latest finished preview", () => {
    const parts = [done("preview_order", preview)];
    expect(show(parts)).toContain("Place order for ₹686");
    expect(show(parts, { last: false })).not.toContain("Place order for");
    expect(show(parts, { working: true })).not.toContain("Place order for");
    expect(show([...parts, done("place_order", order)])).not.toContain("Place order for");
  });

  it("asks again when the server wants a second yes", () => {
    const html = show([done("preview_order", preview), refused("place_order", "SECOND_CONFIRMATION_REQUIRED", { total: 2058 })]);
    expect(html).toContain("₹2,058");
    expect(html).toContain("Yes, place it");
    expect(html).not.toContain("Place order for");
  });

  it("shows bold text and escapes HTML", () => {
    const html = renderToStaticMarkup(<RichText text={"**Dosa** <img src=x onerror=alert(1)>\n\nSecond"} />);
    expect(html).toContain("<strong>Dosa</strong>");
    expect(html).not.toContain("<img");
    expect(html.match(/<p/g)).toHaveLength(2);
  });

  it("names the food mark for screen readers", () => {
    expect(renderToStaticMarkup(<VegMark type="nonveg" />)).toContain('aria-label="Non-vegetarian"');
  });
});

describe("browser calls", () => {
  const answer = (respond: () => Promise<Response>) => vi.stubGlobal("fetch", vi.fn(respond));

  it("return data, or the server's own refusal", async () => {
    answer(async () => Response.json({ total: 1 }));
    expect(await api("/api/cart")).toEqual({ total: 1 });
    answer(async () => Response.json({ error: { code: "OVER_BUDGET", message: "Too much", details: { total: 5 } } }, { status: 409 }));
    await expect(api("/api/cart")).rejects.toMatchObject({ code: "OVER_BUDGET", message: "Too much", details: { total: 5 } });
  });

  it("explain a lost connection and a broken answer", async () => {
    answer(() => Promise.reject(new TypeError("fetch failed")));
    await expect(api("/api/cart")).rejects.toMatchObject({ code: "OFFLINE" });
    answer(async () => new Response("<html>", { status: 502 }));
    await expect(api("/api/cart")).rejects.toMatchObject({ code: "INTERNAL" });
    expect(messageOf(new ApiError("X", "Plain words"))).toBe("Plain words");
    expect(messageOf("odd")).toMatch(/went wrong/);
  });
});

describe("tab storage", () => {
  it("keeps, reads and forgets a value", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    writeTab("a", { b: 1 });
    expect(readTab("a")).toEqual({ b: 1 });
    writeTab("a", null);
    expect(readTab("a")).toBeNull();
    store.set("a", "{broken");
    expect(readTab("a")).toBeNull();
  });

  it("does nothing when storage is blocked", () => {
    vi.stubGlobal("sessionStorage", undefined);
    expect(() => writeTab("a", 1)).not.toThrow();
    expect(readTab("a")).toBeNull();
  });
});

describe("eval report", () => {
  const result = (changes: Partial<Result>): Result => ({
    id: 1, text: "dosa", goal: "order", outcome: "pass", failures: [], violations: [], turns: 2, toolCalls: 4, latencyMs: [1000], models: ["google/gemini-3.8-flash"], costUsd: 0.001, transcript: [], ...changes,
  });

  it("prices known models, and never guesses for others", () => {
    expect(costOf({ model: "google/gemini-3.8-flash", inputTokens: 1_000_000, outputTokens: 1_000_000 })).toBeCloseTo(4.5);
    expect(costOf({ model: "someone/else", inputTokens: 1, outputTokens: 1 })).toBeNaN();
  });

  it("counts violations, and leaves provider errors out of the success rate", () => {
    const report = summarize(
      [result({}), result({ id: 2, outcome: "fail", violations: ["Dosa contains peanut"] }), result({ id: 3, outcome: "provider_error", providerError: "QUOTA_EXHAUSTED" })],
      "http://test",
    );
    expect(report).toContain("| Task success | 2 of the 3 finished, and 1 were right |");
    expect(report).toContain("| Constraint violations | 1 |");
    expect(report).toContain("| Not finished because of model provider errors | 1 |");
    expect(report).toContain("QUOTA_EXHAUSTED");
  });

  it("copes with an empty run", () => expect(summarize([], "http://test")).toContain("| Task success | 0 of the 0 finished, and all 0 were right |"));
});
