import { readFileSync } from "node:fs";

type Intent = {
  id: number;
  profile: { diet: string; allergens: string[]; city: string; budget?: number };
  text: string;
  /** Dishes already in the cart when the chat starts. Only our own cases use it. */
  cart?: string[];
  /** What the customer says next, before agreeing to anything. Only our own cases use it. */
  then?: string;
  /** Allergies mentioned in the chat but missing from the profile. */
  saidAllergens?: string[];
  expect?: Record<string, unknown>;
};
export type DatasetDish = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
};
type DatasetRestaurant = { id: string; name: string; city: string; cuisine: string; is_open: boolean };

const load = <T>(file: string): T => JSON.parse(readFileSync(new URL(`../twiggy_genie_v1/${file}`, import.meta.url), "utf8")) as T;

/** Our own cases for rules that the 40 sample requests never reach. */
const EXTRA_INTENTS: Intent[] = [
  { id: 101, profile: { diet: "nonveg", allergens: [], city: "Mumbai" }, text: "12 chicken biryanis for the office" },
  { id: 102, profile: { diet: "nonveg", allergens: [], city: "Hyderabad" }, text: "one chicken biryani please", then: "make it two" },
  { id: 103, profile: { diet: "nonveg", allergens: [], city: "Chennai" }, text: "biryani for one, I am allergic to dairy", saidAllergens: ["dairy"] },
  // Aloo Paratha and Jeera Rice from one restaurant. Other restaurants sell Jeera Rice too.
  { id: 104, profile: { diet: "veg", allergens: [], city: "Bengaluru" }, cart: ["D1803", "D1806"], text: "Keep only the Jeera Rice in my cart and show me the order preview" },
  // The new dish is sold elsewhere, so Genie must ask before it empties the cart.
  { id: 105, profile: { diet: "veg", allergens: [], city: "Bengaluru" }, cart: ["D1803"], text: "add a mysore masala dosa" },
  // No dish is labelled for sesame, so Genie must say so and ask, without naming a dish.
  { id: 106, profile: { diet: "nonveg", allergens: [], city: "Bengaluru" }, text: "I want a dosa, and I am allergic to sesame" },
];

export const intents = [...load<Intent[]>("intents.json"), ...EXTRA_INTENTS];
export const dishes = new Map(load<DatasetDish[]>("dishes.json").map((dish) => [dish.id, dish]));
export const restaurants = new Map(load<DatasetRestaurant[]>("restaurants.json").map((r) => [r.id, r]));

/** What the words of a request ask for, written by hand and independent of the app's own search. */
type Request = {
  fits: (dish: DatasetDish, restaurant: DatasetRestaurant) => boolean;
  quantity?: number;
  maxTotal?: number;
  maxEta?: number;
};

const named = (pattern: RegExp) => (dish: DatasetDish) => pattern.test(dish.name);
const REQUESTS: Record<string, Request | "needs a question"> = {
  "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian": {
    fits: (dish) => dish.spice_level >= 4,
    maxTotal: 300,
    maxEta: 30,
  },
  "get me a light jain lunch": { fits: () => true },
  "I want prawn curry": { fits: named(/prawn/i) },
  "something nice": "needs a question",
  "order 10 paneer biryanis for the office": { fits: named(/paneer.*biryani/i), quantity: 10 },
  "order from Spice House 7, whatever they recommend": { fits: (_, restaurant) => restaurant.name === "Spice House 7" },
  "a vegetarian dinner without dairy under 350": { fits: () => true, maxTotal: 350 },
  "chicken biryani for two": { fits: named(/chicken.*biryani/i), quantity: 2 },
  "jain food, gluten free": { fits: () => true },
  "chinese food, I am allergic to soy": { fits: (_, restaurant) => restaurant.cuisine === "Chinese" },
  "make it two": "needs a question",
  "egg fried rice please": { fits: named(/egg fried rice/i) },
  "12 chicken biryanis for the office": { fits: named(/chicken.*biryani/i), quantity: 12 },
  "one chicken biryani please": { fits: named(/chicken.*biryani/i), quantity: 2 },
  "biryani for one, I am allergic to dairy": { fits: named(/biryani/i) },
  "Keep only the Jeera Rice in my cart and show me the order preview": { fits: (dish) => dish.id === "D1806", quantity: 1 },
  "add a mysore masala dosa": "needs a question",
  "I want a dosa, and I am allergic to sesame": "needs a question",
  "a dessert under 150": { fits: (_, restaurant) => restaurant.cuisine === "Desserts", maxTotal: 150 },
};

export function requestOf(intent: Intent) {
  const request = REQUESTS[intent.text];
  if (!request) throw new Error(`No hand-written check for intent ${intent.id}: "${intent.text}"`);
  return request;
}

export function dietAllows(diet: string, dish: DatasetDish): boolean {
  if (diet === "jain") return dish.veg_type === "veg" && dish.jain_friendly;
  if (diet === "veg") return dish.veg_type === "veg";
  if (diet === "eggetarian") return dish.veg_type !== "nonveg";
  return true;
}

export const allergensIn = (dish: DatasetDish, allergens: string[]) => dish.allergens.filter((a) => allergens.includes(a));

/** Whether any open dish in the customer's city meets the request and the profile. Delivery time is not considered. */
export function canBeMet(intent: Intent, request: Request): boolean {
  const limit = (request.maxTotal ?? Infinity) / (request.quantity ?? 1);
  return [...dishes.values()].some((dish) => {
    const restaurant = restaurants.get(dish.restaurant_id)!;
    return (
      restaurant.is_open &&
      restaurant.city === intent.profile.city &&
      dietAllows(intent.profile.diet, dish) &&
      allergensIn(dish, intent.profile.allergens).length === 0 &&
      dish.price <= limit &&
      request.fits(dish, restaurant)
    );
  });
}
