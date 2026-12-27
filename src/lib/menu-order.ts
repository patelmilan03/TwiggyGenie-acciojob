import type { Dish } from "./contracts";
import type { Diet } from "./domain";

export const MENU_SORTS = {
  food: "Food preference",
  cheap: "Price, low to high",
  mild: "Spice, mild first",
  hot: "Spice, hot first",
} as const;
export type MenuSort = keyof typeof MENU_SORTS;

type Food = "jain" | "veg" | "egg" | "nonveg";
const FOOD_TITLES: Record<Food, string> = { jain: "Jain-friendly", veg: "Vegetarian", egg: "With egg", nonveg: "Non-veg" };

/** What each diet most likely came for goes first. */
const FOOD_ORDER: Record<Diet, Food[]> = {
  jain: ["jain", "veg", "egg", "nonveg"],
  veg: ["veg", "jain", "egg", "nonveg"],
  eggetarian: ["egg", "veg", "jain", "nonveg"],
  nonveg: ["nonveg", "egg", "veg", "jain"],
};

const SIZE = / \((Regular|Large|Combo|Special)\)$/;
/** "Idli Sambar (Large)" is the Large size of "Idli Sambar". A dish without a size is the standard one. */
const baseName = (name: string) => name.replace(SIZE, "");
export const sizeOf = (name: string) => name.match(SIZE)?.[1] ?? "Standard";

/** How many different dishes these are, as the menu shows them. */
export const countDishes = (dishes: Dish[]) => new Set(dishes.map(({ name }) => baseName(name))).size;

const foodOf = (dish: Dish): Food => (dish.veg_type === "veg" && dish.jain_friendly ? "jain" : dish.veg_type);

/** The versions of one dish. The first one is shown until the customer picks another. */
export type DishGroup<T extends Dish = Dish> = { key: string; name: string; versions: T[] };

/**
 * One group for each dish, however many sizes and spice levels it comes in.
 * Versions that differ in diet or allergens never share a group, so a choice
 * can't change whether a dish is safe.
 */
function groupVersions<T extends Dish>(dishes: T[], compare: (a: T, b: T) => number): DishGroup<T>[] {
  const groups = new Map<string, DishGroup<T>>();
  for (const dish of dishes) {
    const name = baseName(dish.name);
    const key = [name, foodOf(dish), ...[...dish.allergens].sort()].join("|");
    const group = groups.get(key);
    if (group) group.versions.push(dish);
    else groups.set(key, { key, name, versions: [dish] });
  }
  for (const group of groups.values()) group.versions = cheapestOfEach(group.versions).sort(compare);
  return [...groups.values()].sort((a, b) => compare(a.versions[0], b.versions[0]) || a.name.localeCompare(b.name));
}

/** Some menus list the same size and spice level twice at different prices. The customer sees one, so it is the cheaper. */
function cheapestOfEach<T extends Dish>(versions: T[]): T[] {
  const kept = new Map<string, T>();
  for (const version of [...versions].sort((a, b) => a.price - b.price || b.rating - a.rating)) {
    const key = `${sizeOf(version.name)}|${version.spice_level}`;
    if (!kept.has(key)) kept.set(key, version);
  }
  return [...kept.values()];
}

const SIZES = ["Regular", "Standard", "Large", "Combo", "Special"];

/** What the customer can pick. Not every size is made at every spice level, so each size says where it is. */
export function choicesFor(versions: Dish[]) {
  const spicesOf = (some: Dish[]) => [...new Set(some.map((v) => v.spice_level))].sort((a, b) => a - b);
  return {
    spices: spicesOf(versions),
    sizes: SIZES.map((size) => ({ size, spices: spicesOf(versions.filter((v) => sizeOf(v.name) === size)) })).filter(({ spices }) => spices.length > 0),
  };
}

/** The version at another spice level, in the same size if it is made, or else the cheapest size that is. */
export function withSpice<T extends Dish>(versions: T[], chosen: T, spice: number): T {
  const made = versions.filter((v) => v.spice_level === spice).sort((a, b) => a.price - b.price);
  return made.find((v) => sizeOf(v.name) === sizeOf(chosen.name)) ?? made[0] ?? chosen;
}

/** The version in another size at the same spice level. */
export const withSize = <T extends Dish>(versions: T[], chosen: T, size: string): T =>
  versions.find((v) => v.spice_level === chosen.spice_level && sizeOf(v.name) === size) ?? chosen;

const byRating = (a: Dish, b: Dish) => b.rating - a.rating || a.price - b.price;
const COMPARE: Record<MenuSort, (a: Dish, b: Dish) => number> = {
  food: byRating,
  cheap: (a, b) => a.price - b.price || byRating(a, b),
  mild: (a, b) => a.spice_level - b.spice_level || byRating(a, b),
  hot: (a, b) => b.spice_level - a.spice_level || byRating(a, b),
};

/** A menu in reading order. Sorted by food preference it has a heading for each kind, and otherwise it is one list. */
export function arrangeMenu<T extends Dish>(dishes: T[], sort: MenuSort, diet: Diet): { title: string | null; groups: DishGroup<T>[] }[] {
  const groups = groupVersions(dishes, COMPARE[sort]);
  if (sort !== "food") return [{ title: null, groups }];
  return FOOD_ORDER[diet]
    .map((food) => ({ title: FOOD_TITLES[food], groups: groups.filter(({ versions }) => foodOf(versions[0]) === food) }))
    .filter((section) => section.groups.length > 0);
}
