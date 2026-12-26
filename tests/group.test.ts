import { beforeAll, describe, expect, it } from "vitest";
import { viewCart } from "@/lib/commerce/cart";
import { groupMenu, guestItemSchema, setGuestItem, startGroup } from "@/lib/commerce/group";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import type { Menu } from "@/lib/contracts";
import { makeUser, useTestDb } from "./setup";

beforeAll(async () => void (await useTestDb()));

const RIYA = "6f2d3a52-1111-4a6b-8c1d-000000000001";
const KABIR = "6f2d3a52-1111-4a6b-8c1d-000000000002";
const pick = (id: string, dish: string, quantity: number, eats: object = {}) =>
  guestItemSchema.parse({ guest: { id, name: "Riya", diet: "nonveg", allergens: [], ...eats }, dish_id: dish, quantity });
const code = (code: string) => expect.objectContaining({ code });
const first = (menu: Menu, test: (dish: Menu["dishes"][number]) => boolean) => menu.dishes.find(test)!.dish_id;

describe("group orders", () => {
  it("puts friends' dishes in the host's cart and closes when the host orders", async () => {
    const host = await makeUser();
    const group = await startGroup(host, "R001");
    expect((await startGroup(host, "R001")).code).toBe(group.code);

    await setGuestItem(group.code, pick(RIYA, "D0001", 2));
    await setGuestItem(group.code, pick(KABIR, "D0001", 1));
    expect((await viewCart(host)).items).toMatchObject([{ dish_id: "D0001", quantity: 3 }]);
    // Riya changes only her own share.
    await setGuestItem(group.code, pick(RIYA, "D0001", 0));
    expect((await viewCart(host)).items).toMatchObject([{ dish_id: "D0001", quantity: 1 }]);

    await placeOrder(host.id, (await previewOrder(host)).confirmation_id);
    await expect(setGuestItem(group.code, pick(RIYA, "D0001", 1))).rejects.toEqual(code("NOT_FOUND"));
  });

  it("refuses a dish that is unsafe for the friend or for the host", async () => {
    const vegHost = await makeUser({ diet: "veg" });
    const group = await startGroup(vegHost, "R001");
    const menu = await groupMenu(group.code);
    const chicken = first(menu, (dish) => dish.veg_type === "nonveg");
    const gluten = first(menu, (dish) => dish.suitable && dish.allergens.includes("gluten"));
    await expect(setGuestItem(group.code, pick(RIYA, chicken, 1))).rejects.toEqual(code("DIET_CONFLICT"));
    await expect(setGuestItem(group.code, pick(RIYA, gluten, 1, { allergens: ["gluten"] }))).rejects.toEqual(code("ALLERGEN_CONFLICT"));
    expect((await viewCart(vegHost)).items).toEqual([]);
  });

  it("makes the host preview again when a friend changes the cart", async () => {
    const host = await makeUser();
    const { code: link } = await startGroup(host, "R001");
    await setGuestItem(link, pick(RIYA, "D0001", 1));
    const preview = await previewOrder(host);
    await setGuestItem(link, pick(KABIR, "D0001", 1));
    await expect(placeOrder(host.id, preview.confirmation_id)).rejects.toEqual(code("CART_CHANGED"));
  });
});
