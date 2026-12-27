import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt } from "drizzle-orm";
import { z } from "zod";
import type { Menu } from "../contracts";
import { type Db, db, schema } from "../db";
import { MAX_QUANTITY } from "../domain";
import { CommerceError } from "../errors";
import { momentIn } from "../moment";
import { profileSchema, type User } from "../users";
import { listRestaurants } from "./browse";
import { changeCartIn, lockCart, outOfArea, readCart } from "./cart";
import { getMenu } from "./search";
import { assertSafe } from "./safety";

const { dishes, groupItems, groupOrders, orders, restaurants, users } = schema;
const LIFETIME_MS = 3 * 60 * 60_000;

/** Group orders are a bonus feature. Set GROUP_ORDERS=off to turn them off. */
export const groupsEnabled = () => process.env.GROUP_ORDERS !== "off";

export const guestItemSchema = z.object({
  guest: profileSchema.pick({ name: true, diet: true, allergens: true }).extend({ id: z.uuid() }),
  dish_id: z.string().trim().toUpperCase(),
  quantity: z.number().int().min(0).max(MAX_QUANTITY, `You can order at most ${MAX_QUANTITY} of one dish.`),
});

export type GroupView = {
  code: string;
  restaurant: { id: string; name: string };
  host_name: string;
  open: boolean;
  items: { guest_name: string; dish_name: string; spice_level: number; quantity: number }[];
};

/** What the host's own card needs: the link already open, if any, and where a new one can start. */
export type GroupStart = { group: GroupView | null; restaurants: { id: string; name: string }[] };

/** Null when group orders are switched off, so pages leave the card out. */
export async function groupStart(host: User): Promise<GroupStart | null> {
  if (!groupsEnabled()) return null;
  const [restaurants, [latest]] = await Promise.all([
    listRestaurants(host.city),
    db().select().from(groupOrders).where(eq(groupOrders.hostId, host.id)).orderBy(desc(groupOrders.createdAt)).limit(1),
  ]);
  return {
    group: latest && (await isOpen(latest)) ? await viewGroup(latest.code) : null,
    restaurants: restaurants.filter(({ isOpen }) => isOpen).map(({ id, name }) => ({ id, name })),
  };
}

/** Reuses the host's open link for this restaurant, so a second tap doesn't split the group. */
export async function startGroup(host: User, restaurantId: string): Promise<GroupView> {
  if (!groupsEnabled()) throw new CommerceError("NOT_FOUND", "Group orders are switched off.");
  const { restaurant } = await getMenu(host, restaurantId);
  if (!restaurant.is_open) throw new CommerceError("RESTAURANT_CLOSED", `${restaurant.name} is closed and can't take orders.`);
  if (restaurant.city !== host.city) throw outOfArea(host, restaurant);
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

/** Closes the host's own link early. Dishes that friends already added stay in the cart. */
export async function stopGroup(host: User, code: string): Promise<GroupView> {
  await db().transaction(async (tx) => {
    await lockCart(tx, host.id);
    await tx
      .update(groupOrders)
      .set({ expiresAt: new Date() })
      .where(and(eq(groupOrders.code, code), eq(groupOrders.hostId, host.id)));
  });
  return viewGroup(code);
}

/** The cart's own messages can name the host's allergies or another restaurant, which a friend shouldn't see. */
function withoutHostDetails(error: unknown): unknown {
  if (!(error instanceof CommerceError)) return error;
  if (["ALLERGEN_CONFLICT", "DIET_CONFLICT", "CART_RESTAURANT_CONFLICT"].includes(error.code)) {
    return new CommerceError(error.code, "Not available in this group order right now.");
  }
  return error;
}

type GroupRow = typeof groupOrders.$inferSelect;

/** A link stops working when it expires or when the host has placed the order. */
async function isOpen(group: GroupRow, tx: Db = db()): Promise<boolean> {
  if (group.expiresAt <= new Date()) return false;
  const [placed] = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.userId, group.hostId), gt(orders.placedAt, group.createdAt)))
    .limit(1);
  return !placed;
}

async function findGroup(code: string) {
  const [row] = await db()
    .select({ group: groupOrders, host: users, restaurant: { id: restaurants.id, name: restaurants.name } })
    .from(groupOrders)
    .innerJoin(users, eq(users.id, groupOrders.hostId))
    .innerJoin(restaurants, eq(restaurants.id, groupOrders.restaurantId))
    .where(eq(groupOrders.code, code));
  if (!row || !groupsEnabled()) throw new CommerceError("NOT_FOUND", "This group order link isn't valid.");
  return row;
}

/** What anyone with the link may see: first names and dishes, never the host's address, allergies or email. */
export async function viewGroup(code: string): Promise<GroupView> {
  const { group, host, restaurant } = await findGroup(code);
  const items = await db()
    .select({ guest_name: groupItems.guestName, dish_name: dishes.name, spice_level: dishes.spiceLevel, quantity: groupItems.quantity })
    .from(groupItems)
    .innerJoin(dishes, eq(dishes.id, groupItems.dishId))
    .where(eq(groupItems.code, code))
    .orderBy(asc(groupItems.guestName), asc(dishes.name));
  return { code, restaurant, host_name: host.name.split(" ")[0], open: await isOpen(group), items };
}

/** The menu without anything about the host's diet. The friend's own diet is applied in the page and again below. */
export async function groupMenu(code: string): Promise<Menu> {
  const { group, host } = await findGroup(code);
  const menu = await getMenu(host, group.restaurantId);
  return { ...menu, dishes: menu.dishes.map((dish) => ({ ...dish, suitable: true, reason: null })) };
}

/**
 * Sets how many of a dish a friend wants, in the host's cart. The dish is checked
 * against the friend's diet and allergens, not the host's. These portions are
 * recorded as the friend's, so the host still can't add more of a dish that the
 * host can't eat. The host still previews and confirms.
 */
export async function setGuestItem(code: string, input: z.output<typeof guestItemSchema>): Promise<GroupView> {
  const { group, host } = await findGroup(code);
  const { guest, dish_id, quantity } = input;

  const [dish] = await db().select().from(dishes).where(and(eq(dishes.id, dish_id), eq(dishes.restaurantId, group.restaurantId)));
  if (!dish) throw new CommerceError("NOT_FOUND", "That dish isn't on this menu.");
  if (quantity > 0) assertSafe(guest, dish);

  const moment = await momentIn(host.city);
  await db().transaction(async (tx) => {
    await lockCart(tx, host.id);
    // Checked under the lock: the host may be placing the order or closing the link right now.
    const [current] = await tx.select().from(groupOrders).where(eq(groupOrders.code, code));
    if (!(await isOpen(current, tx))) throw new CommerceError("NOT_FOUND", "This group order is closed.");
    const mine = and(eq(groupItems.code, code), eq(groupItems.guestId, guest.id), eq(groupItems.dishId, dish_id));
    const [before] = await tx.select().from(groupItems).where(mine);
    const { lines } = await readCart(tx, host.id);
    const line = lines.find((line) => line.dish.id === dish_id);
    // Only this friend's share changes. The rest of the line belongs to the host or other friends.
    const change = quantity - (before?.quantity ?? 0);
    const target = { dish_id, quantity: (line?.quantity ?? 0) + change, mode: "set" as const, replace_cart: false };
    await changeCartIn(tx, host, target, moment, (line?.forFriends ?? 0) + change).catch((error: unknown) => {
      throw withoutHostDetails(error);
    });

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
