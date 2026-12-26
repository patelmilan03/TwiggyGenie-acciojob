/**
 * Checks a running Twiggy from the outside: pages, API, the MCP server and a
 * whole order, against its real database. No AI model is called.
 *
 *   npm run test:smoke -- http://localhost:3000
 */
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { toolContracts } from "../src/lib/contracts";
import { DEMO_LOGIN } from "../src/lib/demo";

const base = process.argv[2] ?? "http://localhost:3000";

async function step(name: string, run: () => Promise<void>) {
  await run();
  console.log(`✓ ${name}`);
}

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

async function waitUntilUp() {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (await fetch(base).then((response) => response.ok, () => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${base} did not answer within 30 seconds`);
}

async function main() {
  await waitUntilUp();

  await step("public pages load", async () => {
    for (const path of ["/", "/login", "/signup"]) assert.equal((await fetch(base + path)).status, 200, path);
  });

  await step("private pages send visitors to log in", async () => {
    for (const path of ["/chat", "/restaurants", "/orders", "/profile", "/checkout"]) {
      const response = await fetch(base + path);
      assert.match(response.url, /\/login/, path);
    }
  });

  let cookie = "";
  await step("the demo login works and opens every private page", async () => {
    const response = await post("/api/auth/login", { email: DEMO_LOGIN.email, password: DEMO_LOGIN.password });
    assert.equal(response.status, 200);
    cookie = response.headers.getSetCookie()[0].split(";")[0];
    for (const path of ["/chat", "/restaurants", "/restaurants/R001", "/orders", "/profile", "/checkout"]) {
      const page = await fetch(base + path, { headers: { Cookie: cookie }, redirect: "manual" });
      assert.equal(page.status, 200, path);
    }
  });

  await step("the chat reports a missing model key without crashing", async () => {
    const messages = [{ id: "1", role: "user", parts: [{ type: "text", text: "dosa" }] }];
    const response = await post("/api/chat", { messages }, { Cookie: cookie });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "MODEL_UNAVAILABLE");
  });

  await step("an outside assistant can order over MCP", async () => {
    const { token } = await (await post("/api/eval/token", { diet: "veg", allergens: ["peanut"], city: "Bengaluru" })).json();
    const client = new Client({ name: "smoke", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", base), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name).sort(), Object.keys(toolContracts).sort());

    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name, arguments: args });
      assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content)}`);
      return result.structuredContent as Record<string, unknown>;
    };
    const found = (await call("search_restaurants", { max_price: 300 })) as { restaurants: { dishes: { dish_id: string }[] }[] };
    await call("add_to_cart", { dish_id: found.restaurants[0].dishes[0].dish_id });
    const { confirmation_id } = await call("preview_order");
    const { order_id } = await call("place_order", { confirmation_id });
    assert.equal((await call("track_order", { order_id })).status, "PLACED");
    assert.equal((await call("cancel_order", { order_id })).status, "CANCELLED");
    await client.close();
  });

  await step("the daily job needs its secret", async () => {
    assert.equal((await fetch(`${base}/api/cron/keep-alive`)).status, 401);
    const secret = process.env.CRON_SECRET;
    if (secret) assert.equal((await fetch(`${base}/api/cron/keep-alive`, { headers: { Authorization: `Bearer ${secret}` } })).status, 200);
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
