import { describe, expect, it } from "vitest";
import { orderHistory } from "@/lib/commerce/lifecycle";
import { parseQuery } from "@/lib/commerce/query";
import { fitsDiet, unsuitableReason } from "@/lib/commerce/safety";
import { parseAllergen, parseCity, parseDiet } from "@/lib/domain";

const paneer = { name: "Paneer", vegType: "veg", jainFriendly: false, allergens: ["dairy"] } as const;
const egg = { ...paneer, name: "Egg rice", vegType: "egg", allergens: ["egg"] } as const;
const chicken = { ...paneer, name: "Chicken", vegType: "nonveg", allergens: [] } as const;
const khichdi = { ...paneer, name: "Khichdi", jainFriendly: true, allergens: [] } as const;

describe("diet and allergens", () => {
  it.each([
    ["veg", [true, false, false, true]],
    ["jain", [false, false, false, true]],
    ["eggetarian", [true, true, false, true]],
    ["nonveg", [true, true, true, true]],
  ] as const)("%s", (diet, expected) => {
    expect([paneer, egg, chicken, khichdi].map((food) => fitsDiet(diet, food))).toEqual(expected);
  });

  it("reports an allergen even when the diet fits", () => {
    expect(unsuitableReason({ diet: "veg", allergens: ["dairy"] }, paneer)).toBe("Contains dairy");
  });
});

describe("words people use", () => {
  it("maps allergen variants and refuses unknown ones", () => {
    expect(parseAllergen("Peanuts")).toEqual(["peanut"]);
    expect(parseAllergen("tree nuts")).toEqual(["tree_nut"]);
    expect(parseAllergen("nuts")).toEqual(["peanut", "tree_nut"]);
    expect(parseAllergen("milk")).toEqual(["dairy"]);
    expect(parseAllergen("cow's milk")).toEqual(["dairy"]);
    expect(parseAllergen("Cow’s milk")).toEqual(["dairy"]);
    expect(parseAllergen("dairy products")).toEqual(["dairy"]);
    expect(parseAllergen("sesame products")).toBeNull();
    expect(parseAllergen("shellfish")).toEqual(["shellfish"]);
    expect(parseAllergen("sesame")).toBeNull();
  });

  it("maps cities and diets", () => {
    expect(parseCity("bangalore")).toBe("Bengaluru");
    expect(parseCity("New Delhi")).toBe("Delhi");
    expect(parseCity("Paris")).toBeNull();
    expect(parseDiet("Non-Veg")).toBe("nonveg");
    expect(parseDiet("vegan")).toBeNull();
  });
});

describe("sentence-like searches", () => {
  it.each([
    ["biryani for two", { terms: ["biryani"] }],
    ["spicy food under 300", { terms: [], minSpice: 4, maxPrice: 300 }],
    ["paneer without peanuts", { terms: ["paneer"], excludeAllergens: ["peanut"] }],
    ["non-spicy paneer", { terms: ["paneer"], maxSpice: 2 }],
    ["gluten-free jain food within 30 minutes", { terms: [], excludeAllergens: ["gluten"], maxEta: 30 }],
    ["biryani, no nuts and dairy", { terms: ["biryani"], excludeAllergens: ["peanut", "tree_nut", "dairy"] }],
    ["veg biryani", { terms: ["biryani"], vegOnly: true }],
    ["non veg biryani", { terms: ["biryani"], vegOnly: false }],
    ["noodles without chicken", { terms: ["noodle"], unwanted: ["chicken"] }],
    ["Spice House 7", { terms: ["spice", "house"], nameTerms: ["spice", "house", "7"] }],
    ["dosa under ₹1,000", { terms: ["dosa"], maxPrice: 1000 }],
    ["paneer no more than 200", { terms: ["paneer"], maxPrice: 200 }],
    ["paneer, no peanuts, dairy or gluten", { terms: ["paneer"], excludeAllergens: ["peanut", "dairy", "gluten"] }],
    ["I can't eat peanuts, noodles", { terms: ["noodle"], excludeAllergens: ["peanut"] }],
    ["peanut allergy, something spicy", { terms: [], excludeAllergens: ["peanut"], minSpice: 4 }],
    ["i am allergic to sesame, noodles", { terms: ["noodle"], uncheckable: ["sesame"] }],
    ["spicy but no paneer", { terms: [], excludeAllergens: ["dairy"], minSpice: 4 }],
    ["no allergies, dosa", { terms: ["dosa"], uncheckable: [], unwanted: [] }],
    ["I have no allergies", { terms: [], uncheckable: [], unwanted: [] }],
    ["no rush, paneer", { terms: ["paneer"], uncheckable: [], unwanted: [] }],
    ["no preference", { terms: [], uncheckable: [], unwanted: [] }],
    ["dosa without onion", { terms: ["dosa"], unwanted: ["onion"] }],
    ["sugar free dessert", { terms: ["dessert"], uncheckable: ["sugar"] }],
    ["pizza", { terms: ["pizza"] }],
  ])("%s", (text, expected) => expect(parseQuery(text)).toMatchObject(expected));
});

describe("order status simulator", () => {
  const placed = new Date("2026-12-26T12:00:00Z");
  const statusAfter = (seconds: number, cancelled: Date | null = null) =>
    orderHistory(placed, cancelled, new Date(placed.getTime() + seconds * 1000)).at(-1)!.status;

  it("moves through every status in order", () => {
    expect([0, 20, 120, 240, 420, 9999].map((seconds) => statusAfter(seconds))).toEqual([
      "PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERED",
    ]);
  });

  it("stops at the cancellation", () => {
    const history = orderHistory(placed, new Date("2026-12-26T12:00:30Z"), new Date("2026-12-26T13:00:00Z"));
    expect(history.map((event) => event.status)).toEqual(["PLACED", "ACCEPTED", "CANCELLED"]);
  });
});
