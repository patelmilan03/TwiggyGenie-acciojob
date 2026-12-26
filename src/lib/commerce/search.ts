import { asc, eq } from "drizzle-orm";
import type { Dish, Menu, SearchInput, SearchResult } from "../contracts";
import { db, schema } from "../db";
import { type Allergen, ALLERGENS, parseAllergen, SPICY_LEVEL } from "../domain";
import { CommerceError } from "../errors";
import type { User } from "../users";
import { etaMinutes } from "./geo";
import { allergensIn, fitsDiet, unsuitableReason } from "./safety";

type DishRow = typeof schema.dishes.$inferSelect;
type RestaurantRow = typeof schema.restaurants.$inferSelect;
type Candidate = { dish: DishRow; restaurant: RestaurantRow; eta: number };

const RESTAURANT_LIMIT = 5;
const DISHES_PER_RESTAURANT = 3;
const ALTERNATIVE_LIMIT = 5;

/** Words that describe a filter or add nothing, so they shouldn't be matched against names. */
const FILLER = new Set(["food", "dish", "meal", "lunch", "dinner", "breakfast", "something", "some", "a", "the", "with", "and", "for", "jain", "non", "nonveg", "nonvegetarian"]);

const singular = (word: string) => (word.length > 3 ? word.replace(/s$/, "") : word);
const words = (text: string) => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map(singular);

function readQuery(query = "") {
  const all = words(query);
  return {
    terms: all.filter((word) => !FILLER.has(word) && !["spicy", "veg", "vegetarian"].includes(word)),
    spicy: all.includes("spicy"),
    vegOnly: all.includes("vegetarian") || (all.includes("veg") && !all.includes("non")),
  };
}

function toDish({ dish, eta }: { dish: DishRow; eta: number }): Dish {
  return {
    dish_id: dish.id,
    name: dish.name,
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    allergens: dish.allergens,
    price: dish.price,
    rating: dish.rating,
    eta_minutes: eta,
  };
}

const byDishRating = (a: Candidate, b: Candidate) => b.dish.rating - a.dish.rating || a.dish.price - b.dish.price;

export async function searchRestaurants(user: User, input: SearchInput): Promise<SearchResult> {
  const extraAllergens = (input.exclude_allergens ?? []).flatMap((value) => {
    const mapped = parseAllergen(value);
    if (!mapped) {
      throw new CommerceError("INVALID_INPUT", `We can't check for "${value}". Known allergens: ${ALLERGENS.join(", ")}.`);
    }
    return mapped;
  });
  const eater = { diet: user.diet, allergens: [...new Set<Allergen>([...user.allergens, ...extraAllergens])] };

  const { terms, spicy, vegOnly } = readQuery(input.query);
  const cuisineTerms = words(input.cuisine ?? "").filter((word) => !FILLER.has(word));
  const minSpice = input.min_spice ?? (spicy ? SPICY_LEVEL : 0);
  const asked = [input.query, input.cuisine].filter(Boolean).join(" ") || "your request";

  const rows = await db()
    .select({ dish: schema.dishes, restaurant: schema.restaurants })
    .from(schema.dishes)
    .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.dishes.restaurantId))
    .where(eq(schema.restaurants.city, user.city));
  const everything: Candidate[] = rows.map((row) => ({
    ...row,
    eta: etaMinutes(row.dish.prepMinutes, row.restaurant, user.city),
  }));

  const matchesText = ({ dish, restaurant }: Candidate) => {
    const cuisine = words(restaurant.cuisine);
    const food = [...words(dish.name), ...cuisine];
    // Many names mislead ("Biryani Express 31" sells desserts), so one word like "biryani" never matches a name.
    const isNamed = terms.length > 1 && hasAll(words(restaurant.name), terms);
    return (hasAll(food, terms) || isNamed) && hasAll(cuisine, cuisineTerms);
  };

  // Each step narrows the last, so the first one to reach zero is the reason nothing matched.
  const safety: Step[] = [
    { keep: ({ dish }) => fitsDiet(eater.diet, dish) && (!(input.veg_only || vegOnly) || dish.vegType === "veg"), reason: (n) => `None of the ${n} dishes matching ${quote(asked)} fit the diet` },
    { keep: ({ dish }) => allergensIn(eater, dish).length === 0, reason: (n, lost) => `All ${n} dishes matching ${quote(asked)} that fit the diet contain ${foundAllergens(eater, lost)}` },
  ];
  const wishes: Step[] = [
    { keep: ({ dish }) => dish.price <= (input.max_price ?? Infinity), reason: () => `Every safe match costs more than ₹${input.max_price}` },
    { keep: ({ eta }) => eta <= (input.max_eta_minutes ?? Infinity), reason: () => `No safe match can arrive within ${input.max_eta_minutes} minutes` },
    { keep: ({ dish }) => dish.spiceLevel >= minSpice && dish.spiceLevel <= (input.max_spice ?? 5), reason: () => "No safe match has the requested spice level" },
    { keep: ({ restaurant }) => restaurant.rating >= (input.min_rating ?? 0), reason: () => `No match is from a restaurant rated ${input.min_rating} or higher` },
  ];
  const found = narrow(everything, [
    { keep: matchesText, reason: () => `Nothing in ${user.city} matches ${quote(asked)}` },
    { keep: ({ restaurant }) => restaurant.isOpen, reason: () => `Restaurants in ${user.city} matching ${quote(asked)} are closed` },
    ...safety,
    ...wishes,
  ]);

  const groups = new Map<string, Candidate[]>();
  for (const candidate of found.left) {
    groups.set(candidate.restaurant.id, [...(groups.get(candidate.restaurant.id) ?? []), candidate]);
  }
  const ranked = [...groups.values()].sort((a, b) => b[0].restaurant.rating - a[0].restaurant.rating);

  return {
    restaurants: ranked.slice(0, RESTAURANT_LIMIT).map((group) => ({
      restaurant_id: group[0].restaurant.id,
      name: group[0].restaurant.name,
      cuisine: group[0].restaurant.cuisine,
      rating: group[0].restaurant.rating,
      matching_dishes: group.length,
      dishes: group.sort(byDishRating).slice(0, DISHES_PER_RESTAURANT).map(toDish),
    })),
    total_restaurants: ranked.length,
    closed_matches: closedByName(everything, terms),
    no_match_reason: found.reason,
    alternatives: found.reason ? alternatives(everything, safety, wishes, terms) : [],
  };
}

type Step = { keep: (candidate: Candidate) => boolean; reason: (before: number, lost: Candidate[]) => string };

const hasAll = (available: string[], wanted: string[]) => wanted.every((word) => available.includes(word));

const quote = (text: string) => `"${text}"`;

function foundAllergens(eater: { allergens: readonly Allergen[] } & Pick<User, "diet">, candidates: Candidate[]) {
  const labels = new Set(candidates.flatMap(({ dish }) => allergensIn(eater, dish)));
  return [...labels].join(" or ").replaceAll("_", " ");
}

function narrow(candidates: Candidate[], steps: Step[]): { left: Candidate[]; reason: string | null } {
  let left = candidates;
  for (const step of steps) {
    const kept = left.filter(step.keep);
    if (kept.length === 0) return { left: kept, reason: step.reason(left.length, left) };
    left = kept;
  }
  return { left, reason: null };
}

/** Safe, open dishes that ignore the wording but keep the limits, closest wording first. */
function alternatives(everything: Candidate[], safety: Step[], wishes: Step[], terms: string[]) {
  const safe = everything.filter((c) => c.restaurant.isOpen && safety.every((step) => step.keep(c)));
  const withinLimits = safe.filter((c) => wishes.every((step) => step.keep(c)));
  const overlap = ({ dish }: Candidate) => words(dish.name).filter((word) => terms.includes(word)).length;
  const seen = new Set<string>();
  return (withinLimits.length > 0 ? withinLimits : safe)
    .sort((a, b) => overlap(b) - overlap(a) || byDishRating(a, b))
    .filter(({ dish }) => {
      const name = dish.name.replace(/ \((Regular|Large|Special|Combo)\)$/, "");
      return !seen.has(name) && seen.add(name);
    })
    .slice(0, ALTERNATIVE_LIMIT)
    .map((c) => ({ ...toDish(c), restaurant_id: c.restaurant.id, restaurant_name: c.restaurant.name }));
}

function closedByName(everything: Candidate[], terms: string[]): string[] {
  if (terms.length < 2) return [];
  const names = everything
    .filter(({ restaurant }) => !restaurant.isOpen && hasAll(words(restaurant.name), terms))
    .map(({ restaurant }) => restaurant.name);
  return [...new Set(names)];
}

export async function getMenu(user: User, restaurantId: string): Promise<Menu> {
  const [restaurant] = await db().select().from(schema.restaurants).where(eq(schema.restaurants.id, restaurantId));
  if (!restaurant) throw new CommerceError("NOT_FOUND", `There is no restaurant ${restaurantId}.`);
  const dishes = await db()
    .select()
    .from(schema.dishes)
    .where(eq(schema.dishes.restaurantId, restaurantId))
    .orderBy(asc(schema.dishes.id));

  return {
    restaurant: {
      restaurant_id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      rating: restaurant.rating,
      open_hours: restaurant.openHours,
      is_open: restaurant.isOpen,
    },
    dishes: dishes.map((dish) => {
      const reason = unsuitableReason(user, dish);
      return {
        ...toDish({ dish, eta: etaMinutes(dish.prepMinutes, restaurant, restaurant.city) }),
        suitable: reason === null,
        reason,
      };
    }),
  };
}
