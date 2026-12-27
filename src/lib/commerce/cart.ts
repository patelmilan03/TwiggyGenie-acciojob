import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Cart } from "../contracts";
import { type Db, db, schema } from "../db";
import { MAX_QUANTITY, rupees } from "../domain";
import { CommerceError } from "../errors";
import type { User } from "../users";
import { type Moment, momentIn } from "../moment";
import { cartNotice, describeChange } from "./conditions";
import { etaMinutes } from "./geo";
import { assertSafe, unsuitableReason } from "./safety";

const { cartItems, carts, dishes, groupItems, groupOrders, restaurants } = schema;

export type CartContents = {
  restaurant: typeof restaurants.$inferSelect | null;
  /** forFriends counts the portions that friends added in a group order, each checked against the friend's own profile. */
  lines: { dish: typeof dishes.$inferSelect; quantity: number; forFriends: number }[];
};

/**
 * Creates the user's cart row if needed and locks it until the transaction
 * ends, so edits and orders for one user happen one at a time.
 */
export async function lockCart(tx: Db, userId: string) {
  await tx.insert(carts).values({ userId }).onConflictDoNothing();
  await tx.select().from(carts).where(eq(carts.userId, userId)).for("update");
}

export async function readCart(tx: Db, userId: string): Promise<CartContents> {
  const [cart] = await tx
    .select({ restaurant: restaurants })
    .from(carts)
    .innerJoin(restaurants, eq(restaurants.id, carts.restaurantId))
    .where(eq(carts.userId, userId));
  const friends = tx
    .select({ dishId: groupItems.dishId, quantity: sql<number>`sum(${groupItems.quantity})::int`.as("friends_quantity") })
    .from(groupItems)
    .innerJoin(groupOrders, eq(groupOrders.code, groupItems.code))
    .where(eq(groupOrders.hostId, userId))
    .groupBy(groupItems.dishId)
    .as("friends");
  const lines = await tx
    .select({ dish: dishes, quantity: cartItems.quantity, forFriends: sql<number>`coalesce(${friends.quantity}, 0)` })
    .from(cartItems)
    .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
    .leftJoin(friends, eq(friends.dishId, cartItems.dishId))
    .where(eq(cartItems.userId, userId))
    .orderBy(asc(cartItems.addedAt), asc(cartItems.dishId));
  return { restaurant: cart?.restaurant ?? null, lines };
}

const itemsOfHost = (tx: Db, userId: string) =>
  inArray(groupItems.code, tx.select({ code: groupOrders.code }).from(groupOrders).where(eq(groupOrders.hostId, userId)));

/**
 * The account holder must be able to eat every portion that isn't a friend's.
 * Without a group order, that is every portion.
 */
export function assertLineSafe(user: User, { dish, quantity, forFriends }: CartContents["lines"][number]) {
  if (quantity > forFriends) assertSafe(user, dish);
}

/** When the host lowers a dish, friends' shares shrink with it, so a friend can only ever take away portions a friend added. */
async function trimFriends(tx: Db, userId: string, dishId: string, quantity: number) {
  const mine = and(itemsOfHost(tx, userId), eq(groupItems.dishId, dishId));
  let left = quantity;
  for (const share of await tx.select().from(groupItems).where(mine)) {
    const row = and(eq(groupItems.code, share.code), eq(groupItems.guestId, share.guestId), eq(groupItems.dishId, dishId));
    const keep = Math.min(share.quantity, left);
    left -= keep;
    if (keep === 0) await tx.delete(groupItems).where(row);
    else await tx.update(groupItems).set({ quantity: keep }).where(row);
  }
}

/** Friends' shares go with the cart, so an old share can never vouch for a dish in a later order. */
export async function clearCart(tx: Db, userId: string) {
  await tx.delete(groupItems).where(itemsOfHost(tx, userId));
  await tx.delete(cartItems).where(eq(cartItems.userId, userId));
  await tx.update(carts).set({ restaurantId: null, conditions: null }).where(eq(carts.userId, userId));
}

export function cartItemsView(lines: CartContents["lines"]): Cart["items"] {
  return lines.map(({ dish, quantity }) => ({
    dish_id: dish.id,
    name: dish.name,
    quantity,
    unit_price: dish.price,
    line_total: dish.price * quantity,
    spice_level: dish.spiceLevel,
  }));
}

export const cartTotal = (lines: CartContents["lines"]) =>
  lines.reduce((total, { dish, quantity }) => total + dish.price * quantity, 0);

/** The whole order waits for its slowest dish. */
export function cartEta(user: User, { restaurant, lines }: CartContents): number | null {
  if (!restaurant || lines.length === 0) return null;
  return etaMinutes(Math.max(...lines.map(({ dish }) => dish.prepMinutes)), restaurant, user.city);
}

/** What the user should know before ordering. The cart and the order preview both show it. */
export function cartWarnings(user: User, { restaurant, lines }: CartContents): string[] {
  const total = cartTotal(lines);
  const warnings: string[] = [];
  if (restaurant && !restaurant.isOpen) warnings.push(`${restaurant.name} is closed right now.`);
  if (restaurant && restaurant.city !== user.city) {
    warnings.push(`${restaurant.name} is in ${restaurant.city} and can't deliver to ${user.city}.`);
  }
  // The profile may have changed since a dish was added.
  for (const { dish, quantity, forFriends } of lines) {
    const reason = unsuitableReason(user, dish);
    if (!reason) continue;
    warnings.push(
      quantity > forFriends
        ? `${dish.name}: ${reason}. Remove it before ordering.`
        : `${dish.name} is only for your friends. ${reason}.`,
    );
  }
  if (user.budget !== null && total > user.budget) warnings.push(`${rupees(total)} is over the ${rupees(user.budget)} budget.`);
  return [...new Set(warnings)]; // two versions of a dish share a name
}

function toCart(user: User, contents: CartContents, conditionsChanged: string | null): Cart {
  const { restaurant, lines } = contents;
  return {
    restaurant: restaurant && { restaurant_id: restaurant.id, name: restaurant.name, is_open: restaurant.isOpen },
    items: cartItemsView(lines),
    total: cartTotal(lines),
    eta_minutes: cartEta(user, contents),
    budget: user.budget,
    warnings: cartWarnings(user, contents),
    conditions_changed: conditionsChanged,
  };
}

export async function viewCart(user: User): Promise<Cart> {
  const [contents, notice] = await Promise.all([readCart(db(), user.id), cartNotice(user)]);
  return toCart(user, contents, notice);
}

export const outOfArea = (user: Pick<User, "city">, restaurant: { name: string; city: string }) =>
  new CommerceError("OUT_OF_DELIVERY_AREA", `${restaurant.name} is in ${restaurant.city} and can't deliver to ${user.city}.`);

export type CartChange = { dish_id: string; quantity: number; mode: "add" | "set"; replace_cart: boolean };

export async function changeCart(user: User, change: CartChange): Promise<Cart> {
  // Adding nothing would look like a success to an assistant that meant to remove the dish.
  if (change.mode === "add" && change.quantity === 0) {
    throw new CommerceError("INVALID_INPUT", "Adding 0 changes nothing. To remove a dish, use mode 'set' with quantity 0.");
  }
  // Asked for first, so a slow weather service never holds the cart's lock.
  const moment = await momentIn(user.city);
  return db().transaction((tx) => changeCartIn(tx, user, change, moment));
}

/**
 * The same change inside a transaction that the caller already has open.
 * moment is the time and weather now, or null when unknown.
 * friendsAsk is how many portions of the dish friends will have after the change.
 */
export async function changeCartIn(tx: Db, user: User, change: CartChange, moment: Moment | null, friendsAsk?: number): Promise<Cart> {
  await lockCart(tx, user.id);
  const [{ conditions }] = await tx.select({ conditions: carts.conditions }).from(carts).where(eq(carts.userId, user.id));
  const before = await readCart(tx, user.id);
  // Says what was different before this change. The next notice is measured from this change.
  let notice = conditions && moment && describeChange(conditions, moment);
  const rememberMoment = async () => {
    // A friend's dish doesn't mean that the owner has seen the cart again.
    if (friendsAsk !== undefined && before.lines.length > 0) return;
    const now = moment && { ...moment, at: new Date().toISOString() };
    await tx.update(carts).set({ conditions: now }).where(eq(carts.userId, user.id));
  };

  const line = before.lines.find(({ dish }) => dish.id === change.dish_id);
  const current = line?.quantity ?? 0;
  const quantity = change.mode === "set" ? change.quantity : current + change.quantity;

  const [found] = await tx
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(dishes.id, change.dish_id));
  if (!found) throw new CommerceError("NOT_FOUND", `There is no dish ${change.dish_id}.`);
  const { dish, restaurant } = found;

  if (quantity === 0) {
    // Removing is always allowed, even for a dish that is no longer safe.
    await tx
      .delete(cartItems)
      .where(sql`${cartItems.userId} = ${user.id} and ${cartItems.dishId} = ${change.dish_id}`);
    await tx.delete(groupItems).where(and(itemsOfHost(tx, user.id), eq(groupItems.dishId, change.dish_id)));
    if (before.lines.every(({ dish }) => dish.id === change.dish_id)) {
      await clearCart(tx, user.id);
      notice = null;
    } else await rememberMoment();
    return toCart(user, await readCart(tx, user.id), notice);
  }
  if (quantity > MAX_QUANTITY) {
    throw new CommerceError("INVALID_INPUT", `You can order at most ${MAX_QUANTITY} of one dish.`);
  }

  const otherRestaurant = before.restaurant && before.restaurant.id !== restaurant.id ? before.restaurant : null;
  const forFriends = friendsAsk ?? line?.forFriends ?? 0;
  assertLineSafe(user, { dish, quantity, forFriends });
  // Never empty a cart for a dish that can't be delivered. With nothing to lose, the
  // cart only warns and the preview refuses: the brief's tests add D0001 for a user in any city.
  if (otherRestaurant && restaurant.city !== user.city) throw outOfArea(user, restaurant);
  if (!restaurant.isOpen) {
    throw new CommerceError("RESTAURANT_CLOSED", `${restaurant.name} is closed and can't take orders.`);
  }
  if (otherRestaurant) {
    if (!change.replace_cart) {
      throw new CommerceError(
        "CART_RESTAURANT_CONFLICT",
        `The cart has dishes from ${otherRestaurant.name}. One order can hold only one restaurant. ` +
          `Ask the user whether to empty it and order from ${restaurant.name}.`,
        { cart_restaurant: otherRestaurant.name, new_restaurant: restaurant.name },
      );
    }
    await clearCart(tx, user.id);
    notice = null;
  }

  if (quantity < forFriends) await trimFriends(tx, user.id, dish.id, quantity);
  await tx.update(carts).set({ restaurantId: restaurant.id }).where(eq(carts.userId, user.id));
  await tx
    .insert(cartItems)
    .values({ userId: user.id, dishId: dish.id, quantity })
    .onConflictDoUpdate({ target: [cartItems.userId, cartItems.dishId], set: { quantity } });
  await rememberMoment();
  return toCart(user, await readCart(tx, user.id), notice);
}
