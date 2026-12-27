import { beforeAll, describe, expect, it } from "vitest";
import { changeCart, viewCart } from "@/lib/commerce/cart";
import { groupMenu, groupStart, guestItemSchema, setGuestItem, startGroup, stopGroup } from "@/lib/commerce/group";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { getMenu } from "@/lib/commerce/search";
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

  it("checks each dish against the friend who eats it, not the host", async () => {
    const vegHost = await makeUser({ diet: "veg" });
    const group = await startGroup(vegHost, "R001");
    const menu = await getMenu(vegHost, "R001");
    const chicken = first(menu, (dish) => dish.veg_type === "nonveg");
    const gluten = first(menu, (dish) => dish.allergens.includes("gluten"));
    await expect(setGuestItem(group.code, pick(RIYA, chicken, 1, { diet: "veg" }))).rejects.toEqual(code("DIET_CONFLICT"));
    await expect(setGuestItem(group.code, pick(RIYA, gluten, 1, { allergens: ["gluten"] }))).rejects.toEqual(code("ALLERGEN_CONFLICT"));

    await setGuestItem(group.code, pick(RIYA, chicken, 1));
    const order = await placeOrder(vegHost.id, (await previewOrder(vegHost)).confirmation_id);
    expect(order.items).toMatchObject([{ dish_id: chicken, quantity: 1 }]);
  });

  it("never lets a friend's portion vouch for the host's own", async () => {
    const vegHost = await makeUser({ diet: "veg" });
    const group = await startGroup(vegHost, "R001");
    const chicken = first(await getMenu(vegHost, "R001"), (dish) => dish.veg_type === "nonveg");
    const add = (quantity: number, mode: "add" | "set" = "set") => changeCart(vegHost, { dish_id: chicken, quantity, mode, replace_cart: false });

    await setGuestItem(group.code, pick(RIYA, chicken, 2));
    await expect(add(1, "add")).rejects.toEqual(code("DIET_CONFLICT"));
    await add(1); // fewer is fine
    await expect(add(2)).rejects.toEqual(code("DIET_CONFLICT"));
    await add(0);
    await expect(add(1)).rejects.toEqual(code("DIET_CONFLICT"));

    // The share is gone after an order too.
    await setGuestItem(group.code, pick(RIYA, chicken, 1));
    await placeOrder(vegHost.id, (await previewOrder(vegHost)).confirmation_id);
    await expect(add(1)).rejects.toEqual(code("DIET_CONFLICT"));
  });

  it("doesn't let a friend take away the host's portions", async () => {
    const host = await makeUser();
    const { code: link } = await startGroup(host, "R001");
    await setGuestItem(link, pick(RIYA, "D0001", 3));
    await changeCart(host, { dish_id: "D0001", quantity: 2, mode: "set", replace_cart: false });
    await changeCart(host, { dish_id: "D0001", quantity: 1, mode: "add", replace_cart: false });
    await setGuestItem(link, pick(RIYA, "D0001", 0));
    expect((await viewCart(host)).items).toMatchObject([{ dish_id: "D0001", quantity: 1 }]);
  });

  it("shows the host the open link on every page, until it is closed", async () => {
    const host = await makeUser();
    const before = (await groupStart(host))!;
    expect(before.group).toBeNull();
    expect(before.restaurants).toContainEqual({ id: "R001", name: "Chaat Hub 1" });
    expect(before.restaurants.map(({ id }) => id)).not.toContain("R013"); // closed

    const { code: link } = await startGroup(host, "R001");
    expect((await groupStart(host))!.group).toMatchObject({ code: link, restaurant: { id: "R001" } });
    expect((await groupStart(await makeUser()))!.group).toBeNull();
    await stopGroup(host, link);
    expect((await groupStart(host))!.group).toBeNull();
  });

  it("lets only the host stop sharing", async () => {
    const host = await makeUser();
    const { code: link } = await startGroup(host, "R001");
    expect((await stopGroup(await makeUser(), link)).open).toBe(true);
    expect((await stopGroup(host, link)).open).toBe(false);
    await expect(setGuestItem(link, pick(RIYA, "D0001", 1))).rejects.toEqual(code("NOT_FOUND"));
  });

  it("tells a friend nothing about the host's profile or cart", async () => {
    const host = await makeUser({ diet: "veg" });
    const { code: link } = await startGroup(host, "R001");
    expect((await groupMenu(link)).dishes.every((dish) => dish.suitable && dish.reason === null)).toBe(true);
    const elsewhere = first(await getMenu(host, "R007"), (dish) => dish.suitable);
    await changeCart(host, { dish_id: elsewhere, quantity: 1, mode: "add", replace_cart: false });
    await expect(setGuestItem(link, pick(RIYA, "D0001", 1))).rejects.toThrow("Not available in this group order right now.");
  });

  it("makes the host preview again when a friend changes the cart", async () => {
    const host = await makeUser();
    const { code: link } = await startGroup(host, "R001");
    await setGuestItem(link, pick(RIYA, "D0001", 1));
    const preview = await previewOrder(host);
    await setGuestItem(link, pick(KABIR, "D0001", 1));
    await expect(placeOrder(host.id, preview.confirmation_id)).rejects.toEqual(code("CART_CHANGED"));
  });
  it("warns the host about a friend's dish in the preview, as in the cart", async () => {
    const host = await makeUser({ diet: "veg" });
    const { code: link } = await startGroup(host, "R001");
    const meat = first(await getMenu(host, "R001"), (dish) => dish.veg_type === "nonveg");
    await setGuestItem(link, pick(RIYA, meat, 1));
    const { warnings } = await previewOrder(host);
    expect(warnings).toEqual([expect.stringMatching(/is only for your friends/)]);
    expect(warnings).toEqual((await viewCart(host)).warnings);
  });
});
