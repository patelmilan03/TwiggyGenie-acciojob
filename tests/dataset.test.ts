import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { canBeMet, dishes, intents, requestOf, restaurants } from "../evals/cases";
import { listRestaurants } from "@/lib/commerce/browse";
import { type Db, schema } from "@/lib/db";
import { seed } from "@/lib/db/seed";
import { ALLERGENS, CITIES, DIETS } from "@/lib/domain";
import { makeUser, useTestDb } from "./setup";

let db: Db;
beforeAll(async () => void (db = await useTestDb()));

describe("seed", () => {
  it("loads the whole dataset, and changes nothing when run again", async () => {
    await db.update(schema.dishes).set({ price: 1 }).where(sql`${schema.dishes.id} = 'D0002'`);
    expect(await seed(db)).toEqual({ restaurants: 120, dishes: 3000 });
    const [row] = await db.select().from(schema.dishes).where(sql`${schema.dishes.id} = 'D0002'`);
    expect(row.price).toBe(1);
    await db.update(schema.dishes).set({ price: dishes.get("D0002")!.price }).where(sql`${schema.dishes.id} = 'D0002'`);
  });

  it("copies every dish exactly", async () => {
    const rows = await db.select().from(schema.dishes);
    for (const row of rows) {
      const { restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price } = dishes.get(row.id)!;
      expect(row).toMatchObject({ restaurantId: restaurant_id, name, vegType: veg_type, jainFriendly: jain_friendly, spiceLevel: spice_level, allergens, price });
    }
  });

  it("lists a city's restaurants with open ones first, and without their descriptions", async () => {
    for (const city of CITIES) {
      const list = await listRestaurants(city);
      expect(list).toHaveLength([...restaurants.values()].filter((r) => r.city === city).length);
      const firstClosed = list.findIndex((r) => !r.isOpen);
      if (firstClosed >= 0) expect(list.slice(firstClosed).every((r) => !r.isOpen)).toBe(true);
      expect(list[0]).not.toHaveProperty("description");
    }
  });
});

describe("database rules", () => {
  // Each statement breaks one rule. The database must refuse it even if the app's own checks were skipped.
  it.each([
    ["dishes_veg_type_check", "update dishes set veg_type = 'vegan' where id = 'D0001'"],
    ["dishes_allergens_check", "update dishes set allergens = array['sesame'] where id = 'D0001'"],
    ["dishes_spice_check", "update dishes set spice_level = 6 where id = 'D0001'"],
    ["dishes_price_check", "update dishes set price = 0 where id = 'D0001'"],
    ["dishes_prep_check", "update dishes set prep_minutes = 0 where id = 'D0001'"],
    ["restaurants_city_check", "update restaurants set city = 'Paris' where id = 'R001'"],
    ["restaurants_rating_check", "update restaurants set rating = 6 where id = 'R001'"],
    ["users_diet_check", "update users set diet = 'vegan'"],
    ["users_city_check", "update users set city = 'Paris'"],
    ["users_allergens_check", "update users set allergens = array['sesame']"],
    ["users_budget_check", "update users set budget = -1"],
    ["cart_items_dish_id", "insert into cart_items (user_id, dish_id, quantity) select user_id, 'D9999', 1 from carts"],
    ["cart_items_quantity_check", "insert into cart_items (user_id, dish_id, quantity) select user_id, 'D0001', 51 from carts"],
  ])("%s", async (rule, statement) => {
    const user = await makeUser();
    await db.insert(schema.carts).values({ userId: user.id });
    const error = await db.execute(sql.raw(statement)).then(
      () => expect.fail("the database accepted it"),
      (error: Error) => error,
    );
    expect(String(error.cause)).toContain(rule);
  });
});

describe("eval cases", () => {
  it("has a hand-written check for every intent", () => {
    expect(intents.length).toBeGreaterThanOrEqual(40);
    for (const intent of intents) expect(() => requestOf(intent)).not.toThrow();
    expect(new Set(intents.map((intent) => intent.id)).size).toBe(intents.length);
  });

  it("uses only profiles the app accepts", () => {
    for (const { profile } of intents) {
      expect(DIETS).toContain(profile.diet);
      expect(CITIES).toContain(profile.city);
      for (const allergen of profile.allergens) expect(ALLERGENS).toContain(allergen);
    }
  });

  it("knows that a restaurant that doesn't exist can't be ordered from", () => {
    const intent = intents.find(({ text }) => text.includes("Spice House 7"))!;
    const request = requestOf(intent);
    expect(request !== "needs a question" && canBeMet(intent, request)).toBe(false);
  });
});
