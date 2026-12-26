import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt } from "drizzle-orm";
import { z } from "zod";
import type { Menu } from "../contracts";
import { db, schema } from "../db";
import { MAX_QUANTITY } from "../domain";
import { CommerceError } from "../errors";
import { profileSchema, type User } from "../users";
import { changeCartIn, lockCart, readCart } from "./cart";
import { getMenu } from "./search";
import { assertSafe } from "./safety";

const { dishes, groupItems, groupOrders, orders, users } = schema;
const LIFETIME_MS = 3 * 60 * 60_000;

/** Group orders are a bonus feature. Set GROUP_ORDERS=off to turn them off. */
export const groupsEnabled = () => process.env.GROUP_ORDERS !== "off";

export const guestItemSchema = z.object({
  guest: profileSchema.pick({ name: true, diet: true, allergens: true }).extend({ id: z.uuid() }),
  dish_id: z.string().trim().toUpperCase(),
  quantity: z.number().int().min(0).max(MAX_QUANTITY),
});

export type GroupView = {
  code: string;
  host_name: string;
  open: boolean;
  items: { guest_name: string; dish_name: string; quantity: number }[];
};

/** Reuses the host's open link for this restaurant, so a second tap doesn't split the group. */
export async function startGroup(host: User, restaurantId: string): Promise<GroupView> {
  if (!groupsEnabled()) throw new CommerceError("NOT_FOUND", "Group orders are switched off.");
  const { restaurant } = await getMenu(host, restaurantId);
  if (!restaurant.is_open) throw new CommerceError("RESTAURANT_CLOSED", `${restaurant.name} is closed and can't take orders.`);
  if (restaurant.city !== host.city) {
    throw new CommerceError("OUT_OF_DELIVERY_AREA", `${restaurant.name} is in ${restaurant.city} and can't deliver to ${host.city}.`);
  }
  const cart = await readCart(db(), host.id);
  if (cart.restaurant && cart.restaurant.id !== restaurantId) {
    throw new CommerceError("CART_RESTAURANT_CONFLICT", `Your cart has dishes from ${cart.restaurant.name}. Empty it before starting a group order here.`);
  }

  const [latest] = await db()
    .select()
    .from(groupOrders)
    .where(and(eq(groupOrders.hostId, host.id), eq(groupOrders.restaurantId, restaurantId)))
    .orderBy(desc(groupOrders.createdAt))
    .limit(1);
  if (latest && (await isOpen(latest))) return viewGroup(latest.code);

  const code = randomBytes(12).toString("base64url");
  await db().insert(groupOrders).values({ code, hostId: host.id, restaurantId, expiresAt: new Date(Date.now() + LIFETIME_MS) });
  return viewGroup(code);
}

type GroupRow = typeof groupOrders.$inferSelect;

/** A link stops working when it expires or when the host has placed the order. */
async function isOpen(group: GroupRow): Promise<boolean> {
  if (group.expiresAt <= new Date()) return false;
  const [placed] = await db()
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.userId, group.hostId), gt(orders.placedAt, group.createdAt)))
    .limit(1);
  return !placed;
}

async function findGroup(code: string) {
  const [row] = await db()
    .select({ group: groupOrders, host: users })
    .from(groupOrders)
    .innerJoin(users, eq(users.id, groupOrders.hostId))
    .where(eq(groupOrders.code, code));
  if (!row || !groupsEnabled()) throw new CommerceError("NOT_FOUND", "This group order link isn't valid.");
  return row;
}

/** What anyone with the link may see: first names and dishes, never the host's address, allergies or email. */
export async function viewGroup(code: string): Promise<GroupView> {
  const { group, host } = await findGroup(code);
  const items = await db()
    .select({ guest_name: groupItems.guestName, dish_name: dishes.name, quantity: groupItems.quantity })
    .from(groupItems)
    .innerJoin(dishes, eq(dishes.id, groupItems.dishId))
    .where(eq(groupItems.code, code))
    .orderBy(asc(groupItems.guestName), asc(dishes.name));
  return { code, host_name: host.name.split(" ")[0], open: await isOpen(group), items };
}

/** The menu with 'suitable' set for the host. The friend's own diet is applied on top, in the page and again below. */
export async function groupMenu(code: string): Promise<Menu> {
  const { group, host } = await findGroup(code);
  const menu = await getMenu(host, group.restaurantId);
  return { ...menu, dishes: menu.dishes.map((dish) => ({ ...dish, reason: dish.suitable ? null : "Not available in this group order" })) };
}

/**
 * Sets how many of a dish a friend wants, in the host's cart. The dish must be
 * safe for the friend and for the host, so the normal checks on the host's
 * order need no exception. The host still previews and confirms.
 */
export async function setGuestItem(code: string, input: z.output<typeof guestItemSchema>): Promise<GroupView> {
  const { group, host } = await findGroup(code);
  if (!(await isOpen(group))) throw new CommerceError("NOT_FOUND", "This group order is closed.");
  const { guest, dish_id, quantity } = input;

  const [dish] = await db().select().from(dishes).where(and(eq(dishes.id, dish_id), eq(dishes.restaurantId, group.restaurantId)));
  if (!dish) throw new CommerceError("NOT_FOUND", "That dish isn't on this menu.");
  if (quantity > 0) assertSafe(guest, dish);

  await db().transaction(async (tx) => {
    await lockCart(tx, host.id);
    const mine = and(eq(groupItems.code, code), eq(groupItems.guestId, guest.id), eq(groupItems.dishId, dish_id));
    const [before] = await tx.select().from(groupItems).where(mine);
    const { lines } = await readCart(tx, host.id);
    const inCart = lines.find((line) => line.dish.id === dish_id)?.quantity ?? 0;
    // Only this friend's share changes. The host may have removed the dish meanwhile, so never go below zero.
    const target = Math.max(0, inCart + quantity - (before?.quantity ?? 0));
    await changeCartIn(tx, host, { dish_id, quantity: target, mode: "set", replace_cart: false });

    if (quantity === 0) await tx.delete(groupItems).where(mine);
    else {
      await tx
        .insert(groupItems)
        .values({ code, guestId: guest.id, guestName: guest.name, dishId: dish_id, quantity })
        .onConflictDoUpdate({ target: [groupItems.code, groupItems.guestId, groupItems.dishId], set: { quantity, guestName: guest.name } });
    }
  });
  return viewGroup(code);
}
