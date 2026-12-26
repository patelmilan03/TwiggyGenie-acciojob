import { beforeAll, describe, expect, it } from "vitest";
import "./cookies";
import { DELETE, GET, OPTIONS, POST } from "@/app/mcp/route";
import { issueToken, startSession } from "@/lib/session";
import type { User } from "@/lib/users";
import { jar } from "./cookies";
import { makeUser, useTestDb } from "./setup";

beforeAll(async () => void (await useTestDb()));

async function rpc(user: User, method: string, params?: object) {
  const { token } = await issueToken(user.id, "mcp");
  const response = await POST(
    new Request("http://test/mcp", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  return { response, ...(await response.json()) };
}
const call = async (user: User, name: string, args: object = {}) => (await rpc(user, "tools/call", { name, arguments: args })).result;
const refusal = (result: { content: { text: string }[] }) => JSON.parse(result.content[0].text).error.code;

describe("MCP over HTTP", () => {
  it("ignores the login cookie, so another website can't act as the customer", async () => {
    await startSession((await makeUser()).id);
    expect(jar.size).toBe(1);
    const response = await POST(new Request("http://test/mcp", { method: "POST", body: "{}" }));
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain("Bearer");
  });

  it("answers only POST, and lets browsers call it from anywhere", async () => {
    expect(GET().status).toBe(405);
    expect(DELETE().status).toBe(405);
    const preflight = OPTIONS();
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
    expect((await rpc(await makeUser(), "tools/list")).response.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("marks which tools only read and which can't be taken back", async () => {
    const { result } = await rpc(await makeUser(), "tools/list");
    const having = (hint: string) => result.tools.filter((tool: { annotations: Record<string, boolean> }) => tool.annotations[hint]).map((tool: { name: string }) => tool.name).sort();
    expect(having("readOnlyHint")).toEqual(["get_menu", "search_restaurants", "track_order", "view_cart"]);
    expect(having("destructiveHint")).toEqual(["cancel_order", "place_order"]);
  });
});

describe("MCP tool calls", () => {
  it("refuse arguments that don't fit the schema", async () => {
    const user = await makeUser();
    for (const [name, args] of [
      ["get_menu", {}],
      ["add_to_cart", { dish_id: "D0001", quantity: 1.5 }],
      ["add_to_cart", { dish_id: "D0001", mode: "remove" }],
      ["search_restaurants", { max_price: -1 }],
      ["place_order", {}],
    ] as const) {
      expect((await call(user, name, args)).isError, name).toBe(true);
    }
  });

  it("act only for the token's owner, whatever the arguments say", async () => {
    const [owner, stranger] = [await makeUser(), await makeUser()];
    await call(owner, "add_to_cart", { dish_id: "D0001" });
    const { confirmation_id } = (await call(owner, "preview_order")).structuredContent;
    expect(refusal(await call(stranger, "place_order", { confirmation_id }))).toBe("CONFIRMATION_INVALID");
    const { order_id } = (await call(owner, "place_order", { confirmation_id })).structuredContent;
    expect(refusal(await call(stranger, "track_order", { order_id }))).toBe("NOT_FOUND");
    expect(refusal(await call(stranger, "cancel_order", { order_id }))).toBe("NOT_FOUND");
    expect((await call(stranger, "view_cart", { user_id: owner.id })).structuredContent?.items ?? []).toEqual([]);
  });

  it("accept ids in lower case", async () => {
    expect((await call(await makeUser(), "get_menu", { restaurant_id: " r001 " })).structuredContent.restaurant.name).toBe("Chaat Hub 1");
  });

  it("describe every input, so any assistant can use them", async () => {
    const { result } = await rpc(await makeUser(), "tools/list");
    for (const { name, inputSchema } of result.tools as { name: string; inputSchema: { properties?: Record<string, { description?: string }> } }[]) {
      for (const [field, schema] of Object.entries(inputSchema.properties ?? {})) {
        if (["quantity", "mode"].includes(field)) continue; // explained in the tool's own description
        expect(schema.description, `${name}.${field}`).toBeTruthy();
      }
    }
  });
});
