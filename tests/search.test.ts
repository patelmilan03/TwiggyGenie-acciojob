import { beforeAll, describe, expect, it } from "vitest";
import { type DatasetDish, dietAllows, dishes, restaurants } from "../evals/cases";
import { CITY_CENTRES, distanceKm, etaMinutes } from "@/lib/commerce/geo";
import { getMenu, searchRestaurants } from "@/lib/commerce/search";
import type { SearchInput } from "@/lib/contracts";
import { ALLERGENS, CITIES, DIETS } from "@/lib/domain";
import type { User } from "@/lib/users";
import { makeUser, useTestDb } from "./setup";

beforeAll(async () => void (await useTestDb()));

const code = (code: string) => expect.objectContaining({ code });
const placeOf = (dish: DatasetDish) => restaurants.get(dish.restaurant_id)!;

/** The restaurants that should match, worked out from the raw dataset files and not from the app's own code. */
function expected(user: User, fits: (dish: DatasetDish) => boolean) {
  const matches = [...dishes.values()].filter(
    (dish) =>
      placeOf(dish).city === user.city &&
      placeOf(dish).is_open &&
      dietAllows(user.diet, dish) &&
      !dish.allergens.some((allergen) => (user.allergens as string[]).includes(allergen)) &&
      fits(dish),
  );
  return new Set(matches.map((dish) => dish.restaurant_id)).size;
}

describe("filters agree with the raw dataset", () => {
  it.each<[string, SearchInput, (dish: DatasetDish) => boolean]>([
    ["nothing asked", {}, () => true],
    ["veg only", { veg_only: true }, (dish) => dish.veg_type === "veg"],
    ["price", { max_price: 150 }, (dish) => dish.price <= 150],
    ["lowest spice", { min_spice: 5 }, (dish) => dish.spice_level >= 5],
    ["highest spice", { max_spice: 1 }, (dish) => dish.spice_level <= 1],
    ["cuisine", { cuisine: "Biryani" }, (dish) => placeOf(dish).cuisine === "Biryani"],
    ["cuisine in other letters", { cuisine: "north indian" }, (dish) => placeOf(dish).cuisine === "North Indian"],
    ["an extra allergen", { exclude_allergens: ["milk"] }, (dish) => !dish.allergens.includes("dairy")],
    ["several at once", { cuisine: "North Indian", max_price: 250, min_spice: 3 }, (dish) => placeOf(dish).cuisine === "North Indian" && dish.price <= 250 && dish.spice_level >= 3],
  ])("%s", async (_name, input, fits) => {
    for (const city of CITIES) {
      const user = await makeUser({ city, diet: "eggetarian", allergens: ["peanut"] });
      const result = await searchRestaurants(user, input);
      expect(result.total_restaurants, city).toBe(expected(user, fits));
      for (const { dish_id } of result.restaurants.flatMap((r) => r.dishes)) expect(fits(dishes.get(dish_id)!)).toBe(true);
    }
  });

  it("holds every diet and every allergen in every city", async () => {
    for (const diet of DIETS) {
      for (const [i, allergen] of ALLERGENS.entries()) {
        const user = await makeUser({ diet, allergens: [allergen], city: CITIES[i % CITIES.length] });
        const result = await searchRestaurants(user, {});
        expect(result.total_restaurants).toBe(expected(user, () => true));
        for (const dish of [...result.restaurants.flatMap((r) => r.dishes), ...result.alternatives]) {
          expect(dietAllows(diet, dishes.get(dish.dish_id)!)).toBe(true);
          expect(dish.allergens).not.toContain(allergen);
        }
      }
    }
  });
});

describe("results", () => {
  it("shows the best restaurants and dishes first, in short lists", async () => {
    const { restaurants: found, total_restaurants } = await searchRestaurants(await makeUser(), {});
    expect(found).toHaveLength(5);
    expect(total_restaurants).toBeGreaterThan(5);
    const ratings = found.map((r) => r.rating);
    expect(ratings).toEqual([...ratings].sort((a, b) => b - a));
    for (const { dishes } of found) {
      expect(dishes.length).toBeLessThanOrEqual(3);
      const scores = dishes.map((dish) => dish.rating);
      expect(scores).toEqual([...scores].sort((a, b) => b - a));
    }
  });

  it("applies the lowest restaurant rating", async () => {
    const { restaurants: found } = await searchRestaurants(await makeUser(), { min_rating: 4.5 });
    expect(found.length).toBeGreaterThan(0);
    for (const { rating } of found) expect(rating).toBeGreaterThanOrEqual(4.5);
  });

  it("lets a typed filter win over the same limit in the words", async () => {
    const { restaurants: found } = await searchRestaurants(await makeUser(), { query: "dosa under 100", max_price: 1000 });
    expect(found.flatMap((r) => r.dishes).some((dish) => dish.price > 100)).toBe(true);
  });

  it("finds a restaurant by its full name", async () => {
    const { restaurants: found } = await searchRestaurants(await makeUser(), { query: "Dosa Junction 7" });
    expect(found.map((r) => r.restaurant_id)).toEqual(["R007"]);
  });
});

describe("when nothing matches", () => {
  it.each<[string, Record<string, unknown>, SearchInput, RegExp]>([
    ["price", {}, { max_price: 1 }, /costs more than ₹1/],
    ["time", {}, { max_eta_minutes: 1 }, /within 1 minutes/],
    ["rating", {}, { min_rating: 5 }, /rated 5 or higher/],
    ["diet", { diet: "veg", city: "Mumbai" }, { query: "chicken" }, /fit the diet/],
    ["wording", {}, { query: "sushi" }, /Nothing in Bengaluru matches "sushi"/],
  ])("says that the %s is the reason", async (_name, profile, input, reason) => {
    const result = await searchRestaurants(await makeUser(profile), input);
    expect(result).toMatchObject({ restaurants: [], total_restaurants: 0 });
    expect(result.no_match_reason).toMatch(reason);
    expect(result.alternatives.length).toBeGreaterThan(0);
  });

  it("offers different, open dishes from the same city", async () => {
    const { alternatives } = await searchRestaurants(await makeUser(), { query: "sushi" });
    expect(new Set(alternatives.map((dish) => dish.name)).size).toBe(alternatives.length);
    for (const { restaurant_id } of alternatives) expect(restaurants.get(restaurant_id)).toMatchObject({ is_open: true, city: "Bengaluru" });
  });

  it("refuses an extra allergen it can't check", async () => {
    await expect(searchRestaurants(await makeUser(), { exclude_allergens: ["sesame"] })).rejects.toEqual(code("ALLERGEN_UNKNOWN"));
  });
});

describe("menu", () => {
  it("marks each dish as suitable or says why not", async () => {
    const { dishes: menu } = await getMenu(await makeUser({ diet: "veg", allergens: ["gluten"] }), "R001");
    for (const dish of menu) {
      const safe = dish.veg_type === "veg" && !dish.allergens.includes("gluten");
      expect(dish.suitable).toBe(safe);
      expect(dish.reason === null).toBe(safe);
    }
  });

  it("refuses an unknown restaurant", async () => {
    await expect(getMenu(await makeUser(), "R999")).rejects.toEqual(code("NOT_FOUND"));
  });
});

describe("delivery time", () => {
  it("measures distance on the globe", () => {
    const { Bengaluru, Mumbai } = CITY_CENTRES;
    expect(distanceKm(Bengaluru, Bengaluru)).toBe(0);
    expect(distanceKm(Bengaluru, Mumbai)).toBeCloseTo(distanceKm(Mumbai, Bengaluru));
    expect(distanceKm(Bengaluru, Mumbai)).toBeGreaterThan(820);
    expect(distanceKm(Bengaluru, Mumbai)).toBeLessThan(870);
  });

  it("adds travel to the cooking time and rounds up", () => {
    const { lat, lng } = CITY_CENTRES.Pune;
    expect(etaMinutes(20, { lat, lng }, "Pune")).toBe(20);
    // One hundredth of a degree north is 1.11 km, or 2.7 minutes at 25 km/h.
    expect(etaMinutes(20, { lat: lat + 0.01, lng }, "Pune")).toBe(23);
  });
});

describe("what a search says it did", () => {
  it("names the city and only the limits it used", async () => {
    const user = await makeUser({ city: "Pune", diet: "veg", allergens: ["peanut"] });
    const plain = await searchRestaurants(user, {});
    expect(plain.city).toBe("Pune");
    expect(JSON.parse(JSON.stringify(plain.applied_filters))).toEqual({ diet: "veg", exclude_allergens: ["peanut"] });

    const { applied_filters } = await searchRestaurants(user, { query: "paneer under 300", min_spice: 2, exclude_allergens: ["milk"] });
    expect(applied_filters).toMatchObject({ query: "paneer under 300", max_price: 300, min_spice: 2 });
    expect([...applied_filters.exclude_allergens].sort()).toEqual(["dairy", "peanut"]);
  });

  it("reports the limits when nothing matches too", async () => {
    const result = await searchRestaurants(await makeUser(), { max_price: 1 });
    expect(result.no_match_reason).not.toBeNull();
    expect(result.applied_filters.max_price).toBe(1);
  });
});
