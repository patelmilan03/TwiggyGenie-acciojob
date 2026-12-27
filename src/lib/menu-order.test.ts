import { describe, expect, it } from "vitest";
import type { Dish } from "./contracts";
import { arrangeMenu, sizeOf } from "./menu-order";

let id = 0;
const dish = (name: string, extra: Partial<Dish> = {}): Dish => ({
  dish_id: `D${++id}`, name, veg_type: "veg", jain_friendly: false, spice_level: 2, allergens: [], price: 200, rating: 4, eta_minutes: 20, ...extra,
});

const menu = [
  dish("Lemon Rice", { jain_friendly: true, price: 150, spice_level: 0 }),
  dish("Masala Dosa (Large)", { price: 300, spice_level: 4, rating: 4.8 }),
  dish("Masala Dosa", { price: 180, spice_level: 1 }),
  dish("Egg Biryani", { veg_type: "egg", price: 220, spice_level: 3 }),
  dish("Fish Fry", { veg_type: "nonveg", price: 400, spice_level: 5 }),
];
const names = (...args: Parameters<typeof arrangeMenu>) => arrangeMenu(...args).map(({ title, groups }) => [title, ...groups.map((g) => g.name)]);

describe("a menu", () => {
  it("shows the sizes and spice levels of a dish as one row, and keeps every version", () => {
    const [{ groups }] = arrangeMenu(menu, "cheap", "nonveg");
    expect(groups.find(({ name }) => name === "Masala Dosa")!.versions.map((v) => [sizeOf(v.name), v.spice_level])).toEqual([["Standard", 1], ["Large", 4]]);
    expect(groups.flatMap((g) => g.versions)).toHaveLength(menu.length);
  });

  it("never puts versions with other allergens or another diet in one row", () => {
    const mixed = [dish("Upma"), dish("Upma (Large)", { allergens: ["gluten"] }), dish("Upma (Combo)", { jain_friendly: true })];
    expect(arrangeMenu(mixed, "cheap", "veg")[0].groups).toHaveLength(3);
  });

  it("starts with what the person came for", () => {
    expect(names(menu, "food", "nonveg")).toEqual([["Non-veg", "Fish Fry"], ["With egg", "Egg Biryani"], ["Vegetarian", "Masala Dosa"], ["Jain-friendly", "Lemon Rice"]]);
    expect(names(menu, "food", "jain")[0]).toEqual(["Jain-friendly", "Lemon Rice"]);
  });

  it("sorts by price and by spice, and leads with the version that put the dish there", () => {
    expect(names(menu, "cheap", "veg")).toEqual([[null, "Lemon Rice", "Masala Dosa", "Egg Biryani", "Fish Fry"]]);
    expect(names(menu, "mild", "veg")).toEqual([[null, "Lemon Rice", "Masala Dosa", "Egg Biryani", "Fish Fry"]]);
    expect(names(menu, "hot", "veg")).toEqual([[null, "Fish Fry", "Masala Dosa", "Egg Biryani", "Lemon Rice"]]);
    expect(arrangeMenu(menu, "hot", "veg")[0].groups[1].versions[0].price).toBe(300);
  });
});
