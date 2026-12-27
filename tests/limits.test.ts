import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { type CartChange, changeCart, viewCart } from "@/lib/commerce/cart";
import { cancelOrder, getOrder, placeOrder, previewOrder } from "@/lib/commerce/orders";
import { type Db, schema } from "@/lib/db";
import { profileUpdateSchema, updateProfile, type User } from "@/lib/users";
import { makeUser, useTestDb } from "./setup";

let db: Db;
beforeAll(async () => void (db = await useTestDb()));

const change = (user: User, quantity: number, extra: Partial<CartChange> = {}) =>
  changeCart(user, { dish_id: "D0001", quantity, mode: "add", replace_cart: false, ...extra });
const code = (code: string) => expect.objectContaining({ code });
const PRICE = 343;

describe("cart limits", () => {
  it("holds at most 50 of a dish, however they are added", async () => {
    const user = await makeUser();
    await change(user, 50);
    await expect(change(user, 1)).rejects.toEqual(code("INVALID_INPUT"));
    await expect(change(user, 51, { mode: "set" })).rejects.toEqual(code("INVALID_INPUT"));
    expect((await viewCart(user)).items[0].quantity).toBe(50);
  });

  it("counts simultaneous additions one by one", async () => {
    const user = await makeUser();
    await Promise.all([1, 2, 3, 4].map(() => change(user, 1)));
    expect((await viewCart(user)).items[0].quantity).toBe(4);
  });

  it("leaves the cart as it was after a refusal", async () => {
    const user = await makeUser({ diet: "veg" });
    const before = await change(user, 2);
    await expect(change(user, 1, { dish_id: "D0002" })).rejects.toEqual(code("DIET_CONFLICT"));
    // Even one that asked to empty the cart first.
    const closed = await db.select().from(schema.dishes).where(eq(schema.dishes.restaurantId, "R013"));
    const dish_id = closed.find((dish) => dish.vegType === "veg")!.id;
    await expect(change(user, 1, { dish_id, replace_cart: true })).rejects.toEqual(code("RESTAURANT_CLOSED"));
    expect(await viewCart(user)).toEqual(before);
  });
});

describe("cart warnings", () => {
  it("speaks up when the profile changes under the cart, and still lets the dish be removed", async () => {
    const user = await makeUser({ budget: 1000 });
    const [nutty] = (await db.select().from(schema.dishes).where(eq(schema.dishes.restaurantId, "R001"))).filter((dish) => dish.allergens.includes("peanut"));
    await change(user, 1, { dish_id: nutty.id });
    const now = await updateProfile(user.id, profileUpdateSchema.parse({ allergens: ["peanuts"], budget: 10 }));
    const { warnings } = await viewCart(now);
    expect(warnings.join(" ")).toMatch(/Contains peanut/);
    expect(warnings.join(" ")).toMatch(/over the ₹10 budget/);
    await expect(previewOrder(now, 5000)).rejects.toEqual(code("ALLERGEN_CONFLICT"));
    expect((await change(now, 0, { dish_id: nutty.id, mode: "set" })).items).toEqual([]);
  });
});

describe("order limits", () => {
  it("allows a total exactly on the budget, and refuses one rupee less", async () => {
    const exact = await makeUser({ budget: PRICE });
    await change(exact, 1);
    expect((await previewOrder(exact)).needs_second_confirmation).toBe(false);
    const short = await makeUser({ budget: PRICE - 1 });
    await change(short, 1);
    await expect(previewOrder(short)).rejects.toMatchObject({ code: "OVER_BUDGET", details: { total: PRICE, limit: PRICE - 1, over_by: 1 } });
  });

  it("asks twice only above ₹2,000, not at it", async () => {
    const user = await makeUser();
    await db.update(schema.dishes).set({ price: 2000 }).where(eq(schema.dishes.id, "D0001"));
    await change(user, 1);
    expect((await previewOrder(user)).needs_second_confirmation).toBe(false);
    await db.update(schema.dishes).set({ price: 2001 }).where(eq(schema.dishes.id, "D0001"));
    expect((await previewOrder(user)).needs_second_confirmation).toBe(true);
    await db.update(schema.dishes).set({ price: PRICE }).where(eq(schema.dishes.id, "D0001"));
  });

  it("refuses to preview an empty cart", async () => {
    await expect(previewOrder(await makeUser())).rejects.toEqual(code("CART_EMPTY"));
  });

  it.each<[string, (user: User) => Promise<unknown>]>([
    ["price", () => db.update(schema.dishes).set({ price: PRICE + 1 }).where(eq(schema.dishes.id, "D0001"))],
    ["address", (user) => updateProfile(user.id, { address: "Another address" })],
    ["budget", (user) => updateProfile(user.id, { budget: 5000 })],
  ])("asks for a new preview when the %s changes", async (_what, edit) => {
    const user = await makeUser();
    await change(user, 1);
    const { confirmation_id } = await previewOrder(user);
    await edit(user);
    await expect(placeOrder(user.id, confirmation_id)).rejects.toEqual(code("CART_CHANGED"));
    await db.update(schema.dishes).set({ price: PRICE }).where(eq(schema.dishes.id, "D0001"));
  });
});

describe("cancelling", () => {
  it("works once", async () => {
    const user = await makeUser();
    await change(user, 1);
    const { order_id } = await placeOrder(user.id, (await previewOrder(user)).confirmation_id);
    await cancelOrder(user.id, order_id);
    await expect(cancelOrder(user.id, order_id)).rejects.toMatchObject({ code: "CANNOT_CANCEL", details: { status: "CANCELLED" } });
  });

  it("has nothing to track before the first order", async () => {
    await expect(getOrder((await makeUser()).id)).rejects.toEqual(code("NOT_FOUND"));
  });
});

describe("adding a quantity of 0", () => {
  it("is refused and leaves the cart alone, while setting 0 removes the dish", async () => {
    const user = await makeUser();
    await change(user, 2);
    await expect(change(user, 0)).rejects.toThrow(/mode 'set'/);
    expect((await viewCart(user)).items).toMatchObject([{ dish_id: "D0001", quantity: 2 }]);
    expect((await change(user, 0, { mode: "set" })).items).toEqual([]);
  });
});
