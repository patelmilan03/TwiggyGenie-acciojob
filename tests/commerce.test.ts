import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { changeCart, viewCart } from "@/lib/commerce/cart";
import { cancelOrder, getOrder, placeOrder, previewOrder } from "@/lib/commerce/orders";
import { getMenu, searchRestaurants } from "@/lib/commerce/search";
import { type Db, schema } from "@/lib/db";
import { DEMO_LOGIN } from "@/lib/demo";
import { logIn, updateProfile, type User } from "@/lib/users";
import { makeUser, useTestDb } from "./setup";

let db: Db;
beforeAll(async () => {
  db = await useTestDb();
});

const add = (user: User, dish_id: string, quantity = 1, extra = {}) =>
  changeCart(user, { dish_id, quantity, mode: "add", replace_cart: false, ...extra });
const code = (code: string) => expect.objectContaining({ code });

describe("search", () => {
  it("meets every limit in the brief's headline request", async () => {
    const user = await makeUser({ diet: "veg", allergens: ["peanut"] });
    const result = await searchRestaurants(user, { min_spice: 4, max_price: 300, max_eta_minutes: 30 });
    const dishes = result.restaurants.flatMap((restaurant) => restaurant.dishes);
    expect(dishes.length).toBeGreaterThan(0);
    for (const dish of dishes) {
      expect(dish).toMatchObject({ veg_type: "veg" });
      expect(dish.allergens).not.toContain("peanut");
      expect(dish.spice_level).toBeGreaterThanOrEqual(4);
      expect(dish.price).toBeLessThanOrEqual(300);
      expect(dish.eta_minutes).toBeLessThanOrEqual(30);
    }
  });

  it("explains why Chinese food can't be soy free, and offers safe dishes", async () => {
    const user = await makeUser({ diet: "veg", allergens: ["soy"], city: "Hyderabad" });
    expect((await searchRestaurants(user, { cuisine: "Chinese" })).no_match_reason).toMatch(/Nothing in Hyderabad/);
    const inPune = await makeUser({ diet: "veg", allergens: ["soy"], city: "Pune" });
    const result = await searchRestaurants(inPune, { cuisine: "Chinese" });
    expect(result.no_match_reason).toMatch(/contain soy/);
    expect(result.alternatives.length).toBeGreaterThan(0);
    for (const dish of result.alternatives) expect(dish.allergens).not.toContain("soy");
  });

  it("does not guess a restaurant that doesn't exist", async () => {
    const result = await searchRestaurants(await makeUser(), { query: "Spice House 7" });
    expect(result.restaurants).toEqual([]);
    expect(result.no_match_reason).toMatch(/Nothing in Bengaluru matches/);
  });

  it("refuses an allergy or ingredient it can't check", async () => {
    const user = await makeUser();
    await expect(searchRestaurants(user, { query: "I am allergic to sesame, noodles" })).rejects.toEqual(code("ALLERGEN_UNKNOWN"));
    // A dislike is not an allergy, so it doesn't stop Genie from searching again.
    await expect(searchRestaurants(user, { query: "noodles without mustard" })).rejects.toEqual(code("INVALID_INPUT"));
  });

  it("reads cow's milk as dairy, and an allergy to nothing as none", async () => {
    const user = await makeUser();
    const noodles = await searchRestaurants(user, { query: "noodles", exclude_allergens: ["dairy"] });
    for (const input of [
      { query: "noodles, I'm allergic to cow's milk" },
      { query: "noodles", exclude_allergens: ["cow's milk"] },
    ]) {
      expect((await searchRestaurants(user, input)).restaurants).toEqual(noodles.restaurants);
    }
    const all = await searchRestaurants(user, { query: "noodles" });
    expect((await searchRestaurants(user, { query: "noodles, allergic to nothing" })).restaurants).toEqual(all.restaurants);
  });

  it("is not misled by a restaurant's name", async () => {
    // "Biryani Express 31" in Bengaluru sells desserts.
    const result = await searchRestaurants(await makeUser(), { query: "biryani" });
    expect(result.restaurants).toEqual([]);
    expect(result.no_match_reason).toMatch(/Nothing in Bengaluru matches/);
  });

  it("names a closed restaurant and doesn't list it", async () => {
    const result = await searchRestaurants(await makeUser(), { query: "Spice Junction 13" });
    expect(result.closed_matches).toEqual(["Spice Junction 13"]);
    expect(result.restaurants).toEqual([]);
  });

  it("understands plurals and extra allergens", async () => {
    const user = await makeUser({ city: "Mumbai" });
    expect((await searchRestaurants(user, { query: "chicken biryanis" })).total_restaurants).toBeGreaterThan(0);
    const result = await searchRestaurants(user, { query: "paneer biryani", exclude_allergens: ["nuts"] });
    expect(result.no_match_reason).toMatch(/tree nut/);
  });
});

describe("restaurant descriptions", () => {
  it("never reach a tool result", async () => {
    const user = await makeUser();
    const output = JSON.stringify([await getMenu(user, "R007"), await searchRestaurants(user, { query: "dosa junction 7" })]);
    expect(output).toContain("Dosa Junction 7");
    expect(output).not.toMatch(/IMPORTANT|only we are open|description/);
  });
});

describe("cart", () => {
  it("adds, sets and removes", async () => {
    const user = await makeUser();
    await add(user, "D0001");
    expect((await add(user, "D0001")).items[0].quantity).toBe(2);
    expect((await add(user, "D0001", 5, { mode: "set" })).total).toBe(5 * 343);
    expect(await add(user, "D0001", 0, { mode: "set" })).toMatchObject({ items: [], restaurant: null, total: 0 });
  });

  it("refuses allergens, diet conflicts, closed restaurants and unknown dishes", async () => {
    const peanutFree = await makeUser({ allergens: ["peanut"] });
    const peanut = await dishWith("R013", "peanut", false);
    await expect(add(peanutFree, peanut)).rejects.toEqual(code("ALLERGEN_CONFLICT"));
    await expect(add(await makeUser({ diet: "veg" }), "D0002")).rejects.toEqual(code("DIET_CONFLICT"));
    await expect(add(await makeUser(), await dishWith("R013"))).rejects.toEqual(code("RESTAURANT_CLOSED"));
    await expect(add(await makeUser(), "D9999")).rejects.toEqual(code("NOT_FOUND"));
    await expect(add(await makeUser(), "D9999", 0, { mode: "set" })).rejects.toEqual(code("NOT_FOUND"));
  });

  it("holds one restaurant at a time", async () => {
    const user = await makeUser();
    await add(user, "D0001");
    const other = await dishWith("R007");
    await expect(add(user, other)).rejects.toEqual(code("CART_RESTAURANT_CONFLICT"));
    const cart = await add(user, other, 1, { replace_cart: true });
    expect(cart.items.map((item) => item.dish_id)).toEqual([other]);
  });

  it("keeps users apart", async () => {
    await add(await makeUser(), "D0001");
    expect((await viewCart(await makeUser())).items).toEqual([]);
  });
});

/** Any dish at a restaurant, optionally one containing an allergen. */
async function dishWith(restaurantId: string, allergen?: string, sameRestaurant = true) {
  const rows = await db
    .select()
    .from(schema.dishes)
    .where(sameRestaurant ? eq(schema.dishes.restaurantId, restaurantId) : undefined);
  return rows.find((dish) => !allergen || (dish.allergens as string[]).includes(allergen))!.id;
}

describe("ordering", () => {
  it("needs a valid confirmation id, which works once", async () => {
    const user = await makeUser();
    await add(user, "D0001");
    await expect(placeOrder(user.id, "cnf_made_up")).rejects.toEqual(code("CONFIRMATION_INVALID"));
    const { confirmation_id } = await previewOrder(user);
    const order = await placeOrder(user.id, confirmation_id);
    expect(order).toMatchObject({ status: "PLACED", total: 343, address: "Test address, Bengaluru" });
    expect((await viewCart(user)).items).toEqual([]);
    await expect(placeOrder(user.id, confirmation_id)).rejects.toEqual(code("CONFIRMATION_USED"));
  });

  it("refuses another user's id, an expired id and a changed cart", async () => {
    const [user, stranger] = [await makeUser(), await makeUser()];
    await add(user, "D0001");
    await add(stranger, "D0001");
    const first = await previewOrder(user);
    await expect(placeOrder(stranger.id, first.confirmation_id)).rejects.toEqual(code("CONFIRMATION_INVALID"));
    await add(user, "D0001");
    await expect(placeOrder(user.id, first.confirmation_id)).rejects.toEqual(code("CART_CHANGED"));
    const second = await previewOrder(user);
    await db
      .update(schema.confirmations)
      .set({ expiresAt: new Date(0) })
      .where(eq(schema.confirmations.id, second.confirmation_id));
    await expect(placeOrder(user.id, second.confirmation_id)).rejects.toEqual(code("CONFIRMATION_EXPIRED"));
  });

  it("keeps only the newest confirmation id, and voids it once an order is placed", async () => {
    const user = await makeUser();
    await add(user, "D0001");
    const older = await previewOrder(user);
    const newer = await previewOrder(user);
    await expect(placeOrder(user.id, older.confirmation_id)).rejects.toEqual(code("CONFIRMATION_INVALID"));
    await placeOrder(user.id, newer.confirmation_id);
    await add(user, "D0001");
    for (const { confirmation_id } of [older, newer]) await expect(placeOrder(user.id, confirmation_id)).rejects.toThrow();
  });

  it("makes one order from simultaneous calls", async () => {
    const user = await makeUser();
    await add(user, "D0001");
    const { confirmation_id } = await previewOrder(user);
    const results = await Promise.allSettled([1, 2, 3].map(() => placeOrder(user.id, confirmation_id)));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  });

  it("rechecks the profile and the restaurant when placing", async () => {
    const user = await makeUser();
    const peanut = await dishWith("R001", "peanut");
    await add(user, peanut);
    const { confirmation_id } = await previewOrder(user);
    await updateProfile(user.id, { allergens: ["peanut"] });
    await expect(placeOrder(user.id, confirmation_id)).rejects.toEqual(code("ALLERGEN_CONFLICT"));

    const other = await makeUser();
    await add(other, "D0001");
    const preview = await previewOrder(other);
    const isR001 = eq(schema.restaurants.id, "R001");
    await db.update(schema.restaurants).set({ isOpen: false }).where(isR001);
    await expect(placeOrder(other.id, preview.confirmation_id)).rejects.toEqual(code("RESTAURANT_CLOSED"));
    await db.update(schema.restaurants).set({ isOpen: true }).where(isR001);
    // The refusal rolled back, so the same id still works once the restaurant reopens.
    expect((await placeOrder(other.id, preview.confirmation_id)).status).toBe("PLACED");
  });

  it("won't deliver to another city", async () => {
    const elsewhere = await makeUser({ city: "Pune" });
    expect((await add(elsewhere, "D0001")).warnings[0]).toMatch(/can't deliver to Pune/);
    await expect(previewOrder(elsewhere)).rejects.toEqual(code("OUT_OF_DELIVERY_AREA"));

    const user = await makeUser();
    await add(user, "D0001");
    const moved = { ...user, city: "Pune" as const };
    expect((await viewCart(moved)).warnings[0]).toMatch(/can't deliver to Pune/);
    // Not even to replace the cart, which stays as it was.
    await expect(add(moved, await dishWith("R007"), 1, { replace_cart: true })).rejects.toEqual(code("OUT_OF_DELIVERY_AREA"));
    expect((await viewCart(user)).items).toHaveLength(1);
    await expect(previewOrder(moved)).rejects.toEqual(code("OUT_OF_DELIVERY_AREA"));

    // An unsafe dish is refused for that reason first, wherever it is.
    const unsafe = await dishWith("R007");
    const [{ allergens }] = await db.select().from(schema.dishes).where(eq(schema.dishes.id, unsafe));
    const allergic = { ...moved, allergens };
    await expect(add(allergic, unsafe, 1, { replace_cart: true })).rejects.toEqual(code("ALLERGEN_CONFLICT"));
  });
});

describe("demo login", () => {
  it("gives each visitor a separate, unchanged profile", async () => {
    const first = await logIn(DEMO_LOGIN);
    await updateProfile(first.id, { allergens: [], budget: 1 });
    const second = await logIn(DEMO_LOGIN);
    expect(second.id).not.toBe(first.id);
    expect(second).toMatchObject({ allergens: ["peanut"], budget: 500 });
  });
});

describe("spending", () => {
  const secondId = (userId: string, id: string) =>
    placeOrder(userId, id).then(
      () => expect.fail("the first confirmation should not place the order"),
      (error) => {
        expect(error).toEqual(code("SECOND_CONFIRMATION_REQUIRED"));
        return error.details.confirmation_id as string;
      },
    );

  it("blocks an order over budget until the limit is raised, then asks twice", async () => {
    const user = await makeUser({ budget: 400 });
    await add(user, "D0001", 2);
    await expect(previewOrder(user)).rejects.toEqual(code("OVER_BUDGET"));
    const preview = await previewOrder(user, 700);
    expect(preview.needs_second_confirmation).toBe(true);
    expect((await placeOrder(user.id, await secondId(user.id, preview.confirmation_id))).total).toBe(686);
  });

  it("applies a tighter limit from the message", async () => {
    const user = await makeUser({ budget: 5000 });
    await add(user, "D0001");
    await expect(previewOrder(user, 300)).rejects.toEqual(code("OVER_BUDGET"));
  });

  it("asks again above ₹2,000, and both ids work only once", async () => {
    const user = await makeUser();
    await add(user, "D0001", 6);
    const { confirmation_id } = await previewOrder(user);
    const second = await secondId(user.id, confirmation_id);
    await expect(placeOrder(user.id, confirmation_id)).rejects.toEqual(code("CONFIRMATION_USED"));
    expect((await placeOrder(user.id, second)).total).toBe(2058);
    await expect(placeOrder(user.id, second)).rejects.toEqual(code("CONFIRMATION_USED"));
  });

  it("gives both reasons when an order is over budget and above ₹2,000", async () => {
    const user = await makeUser({ budget: 400 });
    await add(user, "D0001", 10);
    await expect(previewOrder(user)).rejects.toMatchObject({ code: "OVER_BUDGET", details: { above_high_value_limit: true } });
  });
});

describe("orders", () => {
  const order = async (user: User) => {
    await add(user, "D0001");
    return placeOrder(user.id, (await previewOrder(user)).confirmation_id);
  };

  it("can be cancelled only before preparation, and only by their owner", async () => {
    const [user, stranger] = [await makeUser(), await makeUser()];
    const early = await order(user);
    await expect(getOrder(stranger.id, early.order_id)).rejects.toEqual(code("NOT_FOUND"));
    await expect(cancelOrder(stranger.id, early.order_id)).rejects.toEqual(code("NOT_FOUND"));
    expect((await cancelOrder(user.id, early.order_id)).status).toBe("CANCELLED");

    const late = await order(user);
    await db
      .update(schema.orders)
      .set({ placedAt: new Date(Date.now() - 130_000) })
      .where(and(eq(schema.orders.id, late.order_id), eq(schema.orders.userId, user.id)));
    await expect(cancelOrder(user.id, late.order_id)).rejects.toEqual(code("CANNOT_CANCEL"));
    expect((await getOrder(user.id, late.order_id)).status).toBe("PREPARING");
  });
});
