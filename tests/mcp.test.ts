import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { beforeAll, describe, expect, it } from "vitest";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { POST as mcp } from "@/app/mcp/route";
import { useTestDb } from "./setup";

beforeAll(async () => {
  await useTestDb();
});

const URL_ = "http://test/mcp";
const requestToken = (profile: unknown) =>
  evalToken(new Request("http://test/api/eval/token", { method: "POST", body: JSON.stringify(profile) }), {
    params: Promise.resolve({}),
  });

/** A real MCP client whose network calls go straight to the route handler. */
async function connect(profile: object) {
  const { token } = await (await requestToken(profile)).json();
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(URL_), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      fetch: async (url, init) =>
        init?.method === "POST" ? mcp(new Request(url, init)) : new Response(null, { status: 405 }),
    }),
  );
  await client.listTools(); // Makes the client check results against the output schemas.
  return async (name: string, args: Record<string, unknown> = {}) => {
    const { content, structuredContent, isError } = await client.callTool({ name, arguments: args });
    const data = JSON.parse((content as { text: string }[])[0].text);
    if (!isError) expect(structuredContent).toEqual(data);
    return { data, isError: Boolean(isError) };
  };
}

describe("MCP server", () => {
  it("lists exactly the eight required tools, with schemas", async () => {
    const { token } = await (await requestToken({ diet: "veg" })).json();
    const response = await mcp(
      new Request(URL_, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    );
    const { tools } = (await response.json()).result;
    expect(tools.map((tool: { name: string }) => tool.name).sort()).toEqual([
      "add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order", "search_restaurants", "track_order", "view_cart",
    ]);
    for (const tool of tools) expect(tool).toMatchObject({ inputSchema: { type: "object" }, outputSchema: { type: "object" } });
  });

  it("shows that an unknown argument was not applied", async () => {
    const call = await connect({ diet: "veg", city: "Bengaluru" });
    const { data, isError } = await call("search_restaurants", { price_max: 100, city: "Mumbai", max_eta_minutes: 40 });
    expect(isError).toBe(false);
    expect(data.city).toBe("Bengaluru");
    expect(data.applied_filters).toEqual({ diet: "veg", exclude_allergens: [], max_eta_minutes: 40 });
  });

  it("rejects a missing or wrong token", async () => {
    for (const headers of [{}, { Authorization: "Bearer nope" }] as HeadersInit[]) {
      expect((await mcp(new Request(URL_, { method: "POST", headers, body: "{}" }))).status).toBe(401);
    }
  });

  it("orders from search to tracking", async () => {
    const call = await connect({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    expect((await call("get_menu", { restaurant_id: "R001" })).data.dishes).toHaveLength(25);
    expect((await call("add_to_cart", { dish_id: "D0001" })).data.total).toBe(343);
    const preview = await call("preview_order");
    const placed = await call("place_order", { confirmation_id: preview.data.confirmation_id });
    expect(placed.isError).toBe(false);
    expect((await call("track_order")).data.order_id).toBe(placed.data.order_id);
    expect((await call("cancel_order", { order_id: placed.data.order_id })).data.status).toBe("CANCELLED");
  });

  it("returns refusals with a stable code", async () => {
    const call = await connect({ diet: "veg" });
    const refused = await call("add_to_cart", { dish_id: "D0002" });
    expect(refused).toMatchObject({ isError: true, data: { error: { code: "DIET_CONFLICT" } } });
  });
});

describe("test token endpoint", () => {
  it("accepts every diet and refuses what it can't enforce", async () => {
    for (const diet of ["veg", "jain", "eggetarian", "nonveg"]) {
      expect((await requestToken({ diet, allergens: ["peanut"], city: "Pune", budget: 500 })).status).toBe(200);
    }
    expect((await requestToken({ diet: "veg", allergens: ["sesame"] })).status).toBe(400);
    expect((await requestToken({ allergens: [] })).status).toBe(400);
  });
});
