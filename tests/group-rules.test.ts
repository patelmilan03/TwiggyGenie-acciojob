import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { changeCart, viewCart } from "@/lib/commerce/cart";
import { guestItemSchema, groupStart, setGuestItem, startGroup, viewGroup } from "@/lib/commerce/group";
import { type Db, schema } from "@/lib/db";
import { makeUser, useTestDb } from "./setup";

let db: Db;
beforeAll(async () => void (db = await useTestDb()));
afterEach(() => void vi.unstubAllEnvs());

const code = (code: string) => expect.objectContaining({ code });
const pick = (dish_id: string, quantity: number) =>
  guestItemSchema.parse({ guest: { id: "6f2d3a52-1111-4a6b-8c1d-000000000001", name: "Riya", diet: "nonveg", allergens: [] }, dish_id, quantity });

describe("starting a group order", () => {
  it("needs an open restaurant in the host's city", async () => {
    await expect(startGroup(await makeUser(), "R013")).rejects.toEqual(code("RESTAURANT_CLOSED"));
    await expect(startGroup(await makeUser({ city: "Pune" }), "R001")).rejects.toEqual(code("OUT_OF_DELIVERY_AREA"));
    await expect(startGroup(await makeUser(), "R999")).rejects.toEqual(code("NOT_FOUND"));
  });

  it("won't mix with a cart from another restaurant", async () => {
    const host = await makeUser();
    await changeCart(host, { dish_id: "D0001", quantity: 1, mode: "add", replace_cart: false });
    await expect(startGroup(host, "R007")).rejects.toEqual(code("CART_RESTAURANT_CONFLICT"));
  });

  it("gives each host a different link", async () => {
    const [a, b] = [await startGroup(await makeUser(), "R001"), await startGroup(await makeUser(), "R001")];
    expect(a.code).not.toBe(b.code);
  });
});

describe("a shared link", () => {
  it("stops working when it expires, and the host then gets a new one", async () => {
    const host = await makeUser();
    const { code: link } = await startGroup(host, "R001");
    await db.update(schema.groupOrders).set({ expiresAt: new Date(0) }).where(eq(schema.groupOrders.code, link));
    expect((await viewGroup(link)).open).toBe(false);
    await expect(setGuestItem(link, pick("D0001", 1))).rejects.toEqual(code("NOT_FOUND"));
    expect((await startGroup(host, "R001")).code).not.toBe(link);
  });

  it("offers only that restaurant's dishes", async () => {
    const { code: link } = await startGroup(await makeUser(), "R001");
    const [other] = await db.select().from(schema.dishes).where(eq(schema.dishes.restaurantId, "R007")).limit(1);
    await expect(setGuestItem(link, pick(other.id, 1))).rejects.toEqual(code("NOT_FOUND"));
  });

  it("starts a friend from zero after the host removes the dish", async () => {
    const host = await makeUser();
    const { code: link } = await startGroup(host, "R001");
    await setGuestItem(link, pick("D0001", 3));
    await changeCart(host, { dish_id: "D0001", quantity: 0, mode: "set", replace_cart: false });
    expect((await viewGroup(link)).items).toEqual([]);
    await setGuestItem(link, pick("D0001", 1));
    expect((await viewCart(host)).items).toMatchObject([{ dish_id: "D0001", quantity: 1 }]);
  });

  it("can be switched off for everyone", async () => {
    const host = await makeUser();
    const { code: link } = await startGroup(host, "R001");
    vi.stubEnv("GROUP_ORDERS", "off");
    await expect(startGroup(host, "R001")).rejects.toEqual(code("NOT_FOUND"));
    expect(await groupStart(host)).toBeNull();
    await expect(viewGroup(link)).rejects.toEqual(code("NOT_FOUND"));
  });
});
