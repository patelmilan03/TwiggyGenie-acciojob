import type { Allergen, Diet, VegType } from "../domain";
import { CommerceError } from "../errors";

type Eater = { diet: Diet; allergens: readonly Allergen[] };
type Food = { name: string; vegType: VegType; jainFriendly: boolean; allergens: readonly Allergen[] };

export function fitsDiet(diet: Diet, food: Food): boolean {
  switch (diet) {
    case "nonveg":
      return true;
    case "eggetarian":
      return food.vegType !== "nonveg";
    case "veg":
      return food.vegType === "veg";
    case "jain":
      return food.vegType === "veg" && food.jainFriendly;
  }
}

export function allergensIn(eater: Eater, food: Food): Allergen[] {
  return food.allergens.filter((allergen) => eater.allergens.includes(allergen));
}

/** Why this person can't eat this dish, or null when they can. */
export function unsuitableReason(eater: Eater, food: Food): string | null {
  const found = allergensIn(eater, food);
  if (found.length > 0) return `Contains ${found.join(", ").replaceAll("_", " ")}`;
  if (!fitsDiet(eater.diet, food)) return `Does not fit a ${eater.diet} diet`;
  return null;
}

/** The hard stop. It runs when a dish is added, at preview and when the order is placed. */
export function assertSafe(eater: Eater, food: Food): void {
  const reason = unsuitableReason(eater, food);
  if (!reason) return;
  const code = allergensIn(eater, food).length > 0 ? "ALLERGEN_CONFLICT" : "DIET_CONFLICT";
  throw new CommerceError(code, `${food.name} can't be ordered: ${reason.toLowerCase()}.`, { dish: food.name });
}
