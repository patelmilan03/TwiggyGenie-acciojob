/**
 * The vocabulary of the app: diets, allergens, cities, statuses and the fixed
 * business numbers. Search, Genie and the evals all read them from here.
 */

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const VEG_TYPES = ["veg", "egg", "nonveg"] as const;
export type VegType = (typeof VEG_TYPES)[number];

export const ALLERGENS = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export type City = (typeof CITIES)[number];

export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Orders above this many rupees need a second confirmation. */
export const HIGH_VALUE_LIMIT = 2000;
/** "Spicy" means this level or higher, on the dataset's 0 to 5 scale. */
export const SPICY_LEVEL = 4;
export const CONFIRMATION_TTL_MINUTES = 10;
export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

export const MAX_QUANTITY = 50;
/** Assumed average delivery speed over the straight-line distance. */
export const TRAVEL_SPEED_KMH = 25;

const ALLERGEN_WORDS: Record<string, readonly Allergen[]> = {
  milk: ["dairy"], lactose: ["dairy"], cheese: ["dairy"], paneer: ["dairy"], butter: ["dairy"], ghee: ["dairy"],
  wheat: ["gluten"], maida: ["gluten"], celiac: ["gluten"], coeliac: ["gluten"],
  groundnut: ["peanut"],
  nut: ["peanut", "tree_nut"],
  treenut: ["tree_nut"], almond: ["tree_nut"], cashew: ["tree_nut"], walnut: ["tree_nut"], pistachio: ["tree_nut"],
  soya: ["soy"], soybean: ["soy"],
  doodh: ["dairy"], dahi: ["dairy"], makhan: ["dairy"], gehu: ["gluten"], gehun: ["gluten"], anda: ["egg"], ande: ["egg"],
  moongfali: ["peanut"], moongphali: ["peanut"], mungfali: ["peanut"], mungphali: ["peanut"],
  kaju: ["tree_nut"], badam: ["tree_nut"], akhrot: ["tree_nut"], pista: ["tree_nut"], jhinga: ["shellfish"],
  prawn: ["shellfish"], shrimp: ["shellfish"], crab: ["shellfish"], crustacean: ["shellfish"], lobster: ["shellfish"],
};

/**
 * Maps what a person writes ("Peanuts", "tree nuts", "milk") to dataset labels.
 * Returns null for a word we can't map, so callers can refuse it: storing an
 * allergen that no dish is labelled with would protect nobody.
 */
export function parseAllergen(input: string): readonly Allergen[] | null {
  const word = input
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    // "Cow's milk" is still milk, and "dairy products" are still dairy.
    .replace(/^(?:cow|buffalo|goat)(?:['’]?s['’]?)?_/, "")
    .replace(/_(?:products?|proteins?|allergy)$/, "");
  for (const form of [word, word.replace(/s$/, "")]) {
    if ((ALLERGENS as readonly string[]).includes(form)) return [form as Allergen];
    const mapped = ALLERGEN_WORDS[form.replace(/_/g, "")];
    if (mapped) return mapped;
  }
  return null;
}

const DIET_WORDS: Record<string, Diet> = {
  vegetarian: "veg", nonvegetarian: "nonveg", egg: "eggetarian", eggitarian: "eggetarian",
};

export function parseDiet(input: string): Diet | null {
  const word = input.trim().toLowerCase().replace(/[\s_-]+/g, "");
  if ((DIETS as readonly string[]).includes(word)) return word as Diet;
  // "vegan" is not listed: it is stricter than any diet the dataset can check.
  return DIET_WORDS[word] ?? null;
}

const CITY_WORDS: Record<string, City> = {
  bangalore: "Bengaluru", bombay: "Mumbai", newdelhi: "Delhi", madras: "Chennai", poona: "Pune",
};

export function parseCity(input: string): City | null {
  const word = input.trim().toLowerCase().replace(/\s+/g, "");
  return CITIES.find((city) => city.toLowerCase() === word) ?? CITY_WORDS[word] ?? null;
}
