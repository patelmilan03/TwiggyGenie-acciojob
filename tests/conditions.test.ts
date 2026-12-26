import { eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { POST as mcp } from "@/app/mcp/route";
import { changeCart, viewCart } from "@/lib/commerce/cart";
import { describeChange } from "@/lib/commerce/conditions";
import { setGuestItem, startGroup } from "@/lib/commerce/group";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { type Db, schema } from "@/lib/db";
import { buildInstructions } from "@/lib/agent/prompt";
import type { Moment } from "@/lib/moment";
import type { User } from "@/lib/users";
import { makeUser, useTestDb } from "./setup";

let db: Db;
beforeAll(async () => void (db = await useTestDb()));

const HOUR = 60 * 60_000;
const lunch = new Date("2026-12-26T07:00:00Z"); // 12:30 in India
const evening = new Date("2026-12-26T14:30:00Z"); // 20:00

let weather: { temperature_2m: number; precipitation: number };
beforeEach(() => {
  vi.stubEnv("SUGGESTIONS", "on");
  vi.useFakeTimers({ toFake: ["Date"], now: lunch });
  weather = { temperature_2m: 27, precipitation: 0 };
  vi.stubGlobal("fetch", async () => Response.json({ current: weather }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const add = (user: User, dish_id = "D0001", extra = {}) => changeCart(user, { dish_id, quantity: 1, mode: "add", replace_cart: false, ...extra });
const EVENING_NOTICE = "This cart is from lunchtime today. It's now dinner time, so its dishes may not suit the moment.";

describe("what counts as a change", () => {
  const mild: Moment = { meal: "lunch", weather: { celsius: 27, raining: false } };
  const later = (hours: number, now: Partial<Moment>, before: Partial<Moment> = {}) =>
    describeChange({ ...mild, ...before, at: lunch.toISOString() }, { ...mild, ...now }, new Date(lunch.getTime() + hours * HOUR));

  it("is another meal time, after at least an hour", () => {
    expect(later(0.9, { meal: "snack" })).toBeNull();
    expect(later(4, { meal: "snack" })).toBe("This cart is from lunchtime today. It's now evening snack time, so its dishes may not suit the moment.");
    expect(later(2, {})).toBeNull();
  });

  it("is the same meal on another day", () => {
    expect(later(24, {})).toMatch(/from lunchtime yesterday\. It's now lunchtime on another day/);
    expect(later(72, {})).toMatch(/from lunchtime on 26 December/);
  });

  it("is rain that came or went", () => {
    expect(later(2, { weather: { celsius: 24, raining: true } })).toBe(
      "This cart is from lunchtime today, when it was 27°C and dry. It's now lunchtime, 24°C and raining, so its dishes may not suit the moment.",
    );
  });

  it("is hot or cold weather that came or went, but not one degree across the line", () => {
    const at = (celsius: number) => ({ weather: { celsius, raining: false } });
    expect(later(2, at(34))).toMatch(/34°C/);
    expect(later(2, at(16))).toMatch(/16°C/);
    expect(later(2, at(32), at(31))).toBeNull();
    expect(later(2, at(22))).toBeNull();
  });

  it("is never guessed from weather we don't know", () => {
    expect(later(2, { weather: null })).toBeNull();
    expect(later(2, { weather: { celsius: 24, raining: true } }, { weather: null })).toBeNull();
  });
});

describe("a cart from another time", () => {
  it("stays as it was, and says what changed", async () => {
    const user = await makeUser();
    expect((await add(user)).conditions_changed).toBeNull();
    vi.setSystemTime(evening);
    const cart = await viewCart(user);
    expect(cart.items).toMatchObject([{ dish_id: "D0001", quantity: 1 }]);
    expect(cart.conditions_changed).toBe(EVENING_NOTICE);
    expect((await previewOrder(user)).conditions_changed).toBe(EVENING_NOTICE);
    expect(buildInstructions(user, { cart })).toContain(`CHANGED: ${EVENING_NOTICE}`);
  });

  it("is mentioned to any assistant that searches for something new", async () => {
    const { token } = await (await evalToken(new Request("http://test/api/eval/token", { method: "POST", body: '{"diet":"nonveg"}' }), { params: Promise.resolve({}) })).json();
    const call = async (name: string, args = {}) => {
      const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
      const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
      return (await (await mcp(new Request("http://test/mcp", { method: "POST", headers, body }))).json()).result.structuredContent;
    };
    expect((await call("search_restaurants")).conditions_changed).toBeNull();
    const [{ dishes }] = (await call("search_restaurants")).restaurants;
    await call("add_to_cart", { dish_id: dishes[0].dish_id });
    vi.setSystemTime(evening);
    expect((await call("search_restaurants")).conditions_changed).toBe(EVENING_NOTICE);
    expect((await call("view_cart")).items).toMatchObject([{ dish_id: dishes[0].dish_id, quantity: 1 }]);
  });

  it("says so once more when it is changed, and then belongs to the new moment", async () => {
    const user = await makeUser();
    await add(user);
    vi.setSystemTime(evening);
    expect((await add(user)).conditions_changed).toBe(EVENING_NOTICE);
    expect((await viewCart(user)).conditions_changed).toBeNull();
  });

  it("has nothing to say once it is emptied or replaced", async () => {
    const user = await makeUser();
    const [elsewhere] = await db
      .select({ id: schema.dishes.id, restaurantId: schema.dishes.restaurantId })
      .from(schema.dishes)
      .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.dishes.restaurantId))
      .where(eq(schema.restaurants.id, "R007"));
    await db.update(schema.restaurants).set({ city: "Bengaluru", isOpen: true }).where(eq(schema.restaurants.id, "R007"));
    await add(user);
    vi.setSystemTime(evening);
    expect((await add(user, elsewhere.id, { replace_cart: true })).conditions_changed).toBeNull();
    vi.setSystemTime(evening.getTime() + 24 * HOUR);
    expect((await add(user, elsewhere.id, { quantity: 0, mode: "set" })).conditions_changed).toBeNull();
    expect((await viewCart(user)).conditions_changed).toBeNull();
  });

  it("is still from lunch for its owner after a friend adds a dish", async () => {
    const host = await makeUser();
    await add(host);
    vi.setSystemTime(evening);
    const { code } = await startGroup(host, "R001");
    const guest = { id: "11111111-1111-4111-8111-111111111111", name: "Ravi", diet: "nonveg" as const, allergens: [] };
    await setGuestItem(code, { guest, dish_id: "D0001", quantity: 1 });
    expect((await viewCart(host)).conditions_changed).toBe(EVENING_NOTICE);
  });

  it("can still be ordered after the weather turns between the preview and the yes", async () => {
    const user = await makeUser();
    await add(user);
    const { confirmation_id } = await previewOrder(user);
    weather = { temperature_2m: 20, precipitation: 3 };
    expect((await placeOrder(user.id, confirmation_id)).status).toBe("PLACED");
  });

  it("works without the weather service, and says nothing when the feature is off", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    const user = await makeUser();
    await add(user);
    vi.setSystemTime(evening);
    expect((await viewCart(user)).conditions_changed).toBe(EVENING_NOTICE);
    vi.stubEnv("SUGGESTIONS", "off");
    expect((await viewCart(user)).conditions_changed).toBeNull();
  });
});
