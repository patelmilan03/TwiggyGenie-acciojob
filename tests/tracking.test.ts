import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import "./cookies";
import { GET as events } from "@/app/api/orders/[id]/events/route";
import { changeCart } from "@/lib/commerce/cart";
import { listOrders, placeOrder, previewOrder } from "@/lib/commerce/orders";
import type { Order } from "@/lib/contracts";
import { type Db, schema } from "@/lib/db";
import { issueToken } from "@/lib/session";
import type { User } from "@/lib/users";
import { makeUser, useTestDb } from "./setup";

let db: Db;
beforeAll(async () => void (db = await useTestDb()));
afterEach(() => void vi.useRealTimers());

async function order(user: User): Promise<Order> {
  await changeCart(user, { dish_id: "D0001", quantity: 1, mode: "add", replace_cart: false });
  return placeOrder(user.id, (await previewOrder(user)).confirmation_id);
}
const age = (id: string, seconds: number) =>
  db.update(schema.orders).set({ placedAt: new Date(Date.now() - seconds * 1000) }).where(eq(schema.orders.id, id));

async function track(user: User, id: string) {
  const { token } = await issueToken(user.id, "session");
  const abort = new AbortController();
  const request = new Request("http://test", { headers: { Authorization: `Bearer ${token}` }, signal: abort.signal });
  const response = await events(request, { params: Promise.resolve({ id }) });
  return { response, abort };
}

describe("live tracking", () => {
  it("sends the final status, says it is the end and closes", async () => {
    const user = await makeUser();
    const { order_id } = await order(user);
    await age(order_id, 500);
    const { response } = await track(user, order_id);
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    const text = await response.text();
    expect(JSON.parse(text.split("\n")[0].replace("data: ", "")).status).toBe("DELIVERED");
    expect(text).toContain("event: end");
  });

  it("sends a message only when the status changes", async () => {
    const user = await makeUser();
    const { order_id } = await order(user);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { response } = await track(user, order_id);
    const reader = response.body!.getReader();
    const next = async () => new TextDecoder().decode((await reader.read()).value);

    expect(await next()).toContain('"status":"PLACED"');
    vi.advanceTimersByTime(5_000);
    expect(await next()).toBe(": waiting\n\n");
    await age(order_id, 30);
    vi.advanceTimersByTime(5_000);
    expect(await next()).toContain('"status":"ACCEPTED"');
    await reader.cancel();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not stream someone else's order", async () => {
    const { order_id } = await order(await makeUser());
    expect((await track(await makeUser(), order_id)).response.status).toBe(404);
  });
});

describe("order history", () => {
  it("lists the newest first, up to the limit", async () => {
    const user = await makeUser();
    const older = await order(user);
    await age(older.order_id, 3600);
    const newer = await order(user);
    expect((await listOrders(user.id)).map((o) => o.order_id)).toEqual([newer.order_id, older.order_id]);
    expect(await listOrders(user.id, 1)).toHaveLength(1);
    expect(await listOrders((await makeUser()).id)).toEqual([]);
  });

  it("keeps the price paid when the menu changes later", async () => {
    const user = await makeUser();
    await order(user);
    await db.update(schema.dishes).set({ price: 999 }).where(eq(schema.dishes.id, "D0001"));
    expect((await listOrders(user.id))[0]).toMatchObject({ total: 343, items: [{ unit_price: 343 }] });
    await db.update(schema.dishes).set({ price: 343 }).where(eq(schema.dishes.id, "D0001"));
  });
});
