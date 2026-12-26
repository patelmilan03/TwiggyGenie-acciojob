import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { jar } from "./cookies";
import { POST as logInRoute } from "@/app/api/auth/login/route";
import { POST as logOutRoute } from "@/app/api/auth/logout/route";
import { POST as signUpRoute } from "@/app/api/auth/signup/route";
import { GET as getCart, POST as postCart } from "@/app/api/cart/route";
import { GET as keepAlive } from "@/app/api/cron/keep-alive/route";
import { POST as postGroupItem } from "@/app/api/groups/[code]/items/route";
import { DELETE as deleteGroup, GET as getGroup } from "@/app/api/groups/[code]/route";
import { POST as postGroup } from "@/app/api/groups/route";
import { POST as postMcpToken } from "@/app/api/mcp-token/route";
import { GET as getMe, PATCH as patchMe } from "@/app/api/me/route";
import { POST as postCancel } from "@/app/api/orders/[id]/cancel/route";
import { GET as getOrderRoute } from "@/app/api/orders/[id]/route";
import { POST as postPreview } from "@/app/api/orders/preview/route";
import { GET as getOrders, POST as postOrder } from "@/app/api/orders/route";
import { GET as getMenuRoute } from "@/app/api/restaurants/[id]/menu/route";
import { GET as getRestaurants } from "@/app/api/restaurants/route";
import { POST as wake } from "@/app/api/wake/route";
import { route } from "@/lib/api";
import { type Db, schema } from "@/lib/db";
import { startSession, userFromToken } from "@/lib/session";
import { makeUser, useTestDb } from "./setup";

let db: Db;
beforeAll(async () => void (db = await useTestDb()));
beforeEach(() => jar.clear());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type Handler = (request: Request, context: { params: Promise<never> }) => Promise<Response>;

/** Calls a route handler the way Next does, and reads its JSON. */
async function call(handler: unknown, { method = "GET", path = "/", body, params = {}, headers }: { method?: string; path?: string; body?: unknown; params?: object; headers?: HeadersInit } = {}) {
  const request = new Request(`http://test${path}`, { method, headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  const response = await (handler as Handler)(request, { params: Promise.resolve(params as never) });
  return { status: response.status, data: await response.json(), response };
}
const post = (handler: unknown, body: unknown = {}, params = {}) => call(handler, { method: "POST", body, params });
const logInAs = async (profile = {}) => {
  const user = await makeUser(profile);
  await startSession(user.id);
  return user;
};

describe("every private route", () => {
  it.each([
    ["cart", getCart], ["change cart", postCart], ["profile", getMe], ["change profile", patchMe], ["orders", getOrders],
    ["place order", postOrder], ["preview", postPreview], ["order", getOrderRoute], ["cancel", postCancel],
    ["restaurants", getRestaurants], ["menu", getMenuRoute], ["start group", postGroup], ["stop group", deleteGroup], ["MCP token", postMcpToken],
  ])("%s needs a login", async (_name, handler) => {
    expect(await post(handler, {}, { id: "R001" })).toMatchObject({ status: 401, data: { error: { code: "UNAUTHENTICATED" } } });
  });
});

describe("request handling", () => {
  it("explains bad input with the field's name", async () => {
    await logInAs();
    expect(await post(postCart, "{not json")).toMatchObject({ status: 400, data: { error: { code: "INVALID_INPUT", message: expect.stringMatching(/JSON/) } } });
    const { status, data } = await post(postCart, { dish_id: "D0001", quantity: -1 });
    expect(status).toBe(400);
    expect(data.error.message).toMatch(/^quantity: /);
  });

  it("refuses an oversized body", async () => {
    await logInAs();
    expect(await post(postCart, { dish_id: "x".repeat(20_001) })).toMatchObject({ status: 400, data: { error: { message: expect.stringMatching(/too large/) } } });
  });

  it("hides the details of an unexpected error", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { status, data } = await call(route(async () => Promise.reject(new Error("password=hunter2"))));
    expect(status).toBe(500);
    expect(data.error.code).toBe("INTERNAL");
    expect(JSON.stringify(data)).not.toContain("hunter2");
    expect(logged).toHaveBeenCalled();
  });
});

describe("auth routes", () => {
  const details = { name: "Asha", email: "asha@example.com", password: "long-enough", diet: "veg", allergens: [], city: "Pune", address: "2 FC Road" };

  it("signs up, stays signed in, logs out and logs in again", async () => {
    const signedUp = await post(signUpRoute, details);
    expect(signedUp).toMatchObject({ status: 201, data: { email: details.email, city: "Pune" } });
    expect(JSON.stringify(signedUp.data)).not.toMatch(/password/i);
    expect((await call(getMe)).data.name).toBe("Asha");

    expect((await post(logOutRoute)).data).toEqual({ ok: true });
    expect((await call(getMe)).status).toBe(401);

    expect((await post(logInRoute, { email: details.email, password: "wrong-one" })).status).toBe(401);
    expect((await post(logInRoute, { email: details.email, password: details.password })).status).toBe(200);
    expect((await call(getMe)).status).toBe(200);
  });

  it("slows down password guessing", async () => {
    const guess = () => call(logInRoute, { method: "POST", body: { email: "a@example.com", password: "guess" }, headers: { "x-forwarded-for": "9.9.9.9" } });
    for (let i = 0; i < 10; i++) expect((await guess()).status).toBe(401);
    expect((await guess()).status).toBe(429);
  });
});

describe("shopping routes", () => {
  it("orders over plain HTTP, from search to cancel", async () => {
    await logInAs({ diet: "veg" });
    const search = await call(getRestaurants, { path: "/?max_price=350&veg_only=true&cuisine=&exclude_allergens=peanut,soy" });
    expect(search.status).toBe(200);
    for (const dish of search.data.restaurants.flatMap((r: { dishes: unknown[] }) => r.dishes)) {
      expect(dish.price).toBeLessThanOrEqual(350);
      expect(dish.veg_type).toBe("veg");
      expect(dish.allergens).not.toContain("peanut");
      expect(dish.allergens).not.toContain("soy");
    }
    expect((await call(getMenuRoute, { params: { id: "r001" } })).data.restaurant.restaurant_id).toBe("R001");

    expect((await post(postCart, { dish_id: "d0001" })).data.items).toHaveLength(1);
    expect((await call(getCart)).data.total).toBe(343);
    const { confirmation_id } = (await post(postPreview)).data;
    const placed = await post(postOrder, { confirmation_id });
    expect(placed).toMatchObject({ status: 201, data: { status: "PLACED", total: 343 } });
    const id = placed.data.order_id;
    expect((await call(getOrders)).data.orders.map((order: { order_id: string }) => order.order_id)).toEqual([id]);
    expect((await call(getOrderRoute, { params: { id } })).data.can_cancel).toBe(true);
    expect((await post(postCancel, {}, { id })).data.status).toBe("CANCELLED");
    expect((await post(postCancel, {}, { id })).status).toBe(409);
  });

  it("answers refusals with 409, and a missing thing with 404", async () => {
    await logInAs({ diet: "veg" });
    expect(await post(postCart, { dish_id: "D0002" })).toMatchObject({ status: 409, data: { error: { code: "DIET_CONFLICT" } } });
    expect((await post(postPreview)).data.error.code).toBe("CART_EMPTY");
    expect((await call(getMenuRoute, { params: { id: "R999" } })).status).toBe(404);
    expect((await call(getOrderRoute, { params: { id: "ord_none" } })).status).toBe(404);
  });

  it("refuses search filters that make no sense", async () => {
    await logInAs();
    for (const query of ["max_price=cheap", "max_price=-1", "min_spice=9", "veg_only=perhaps"]) {
      expect((await call(getRestaurants, { path: `/?${query}` })).status, query).toBe(400);
    }
  });

  it("changes the profile", async () => {
    await logInAs();
    expect((await call(patchMe, { method: "PATCH", body: { allergens: ["milk"], budget: 250 } })).data).toMatchObject({ allergens: ["dairy"], budget: 250 });
    expect((await call(patchMe, { method: "PATCH", body: { diet: "vegan" } })).status).toBe(400);
  });

  it("issues an MCP token that belongs to the signed-in user", async () => {
    const user = await logInAs();
    const { status, data } = await post(postMcpToken);
    expect(status).toBe(201);
    expect((await userFromToken(data.token))?.id).toBe(user.id);
    expect(Date.parse(data.expires_at)).toBeGreaterThan(Date.now());
  });
});

describe("group routes", () => {
  const guest = { id: "6f2d3a52-1111-4a6b-8c1d-000000000001", name: "Riya", diet: "nonveg", allergens: [] };

  it("lets a friend without an account add a dish, and shows nothing private", async () => {
    const host = await logInAs({ allergens: ["shellfish"] });
    const { code } = (await post(postGroup, { restaurant_id: "r001" })).data;
    jar.clear();
    expect((await post(postGroupItem, { guest, dish_id: "D0001", quantity: 2 }, { code })).status).toBe(200);
    const { data } = await call(getGroup, { params: { code } });
    expect(data).toMatchObject({ open: true, host_name: "Test", items: [{ guest_name: "Riya", quantity: 2 }] });
    for (const secret of [host.id, host.address, "shellfish", guest.id]) expect(JSON.stringify(data)).not.toContain(secret);
  });

  it("closes the link when its host asks, and not for anyone else", async () => {
    const host = await logInAs();
    const { code } = (await post(postGroup, { restaurant_id: "R001" })).data;
    await logInAs();
    expect((await call(deleteGroup, { method: "DELETE", params: { code } })).data.open).toBe(true);
    await startSession(host.id);
    expect((await call(deleteGroup, { method: "DELETE", params: { code } })).data.open).toBe(false);
  });

  it("refuses a wrong link and a guest without a proper id", async () => {
    expect((await call(getGroup, { params: { code: "nope" } })).status).toBe(404);
    expect((await post(postGroupItem, { guest: { ...guest, id: "1" }, dish_id: "D0001", quantity: 1 }, { code: "nope" })).status).toBe(400);
  });
});

describe("waking the database", () => {
  it("needs no login, and runs a query", async () => {
    const query = vi.spyOn(db, "execute");
    expect(await call(wake, { method: "POST" })).toMatchObject({ status: 200, data: { ok: true } });
    expect(query).toHaveBeenCalledOnce();
  });
});

describe("daily keep-alive job", () => {
  const run = (secret?: string) => call(keepAlive, { headers: secret ? { Authorization: `Bearer ${secret}` } : {} });

  it("stays locked without the right secret, and when none is configured", async () => {
    vi.stubEnv("CRON_SECRET", "right");
    expect((await run()).status).toBe(401);
    expect((await run("wrong")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await run("")).status).toBe(401);
    expect((await run("undefined")).status).toBe(401);
  });

  it("checks the database and records each run in one row", async () => {
    vi.stubEnv("CRON_SECRET", "right");
    expect((await run("right")).data).toEqual({ ok: true, restaurants: 120 });
    await run("right");
    expect(await db.select().from(schema.jobRuns)).toHaveLength(1);
  });
});
