import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { Order, OrderPreview } from "../contracts";
import { type Db, db, schema } from "../db";
import { CONFIRMATION_TTL_MINUTES, HIGH_VALUE_LIMIT } from "../domain";
import { CommerceError } from "../errors";
import type { User } from "../users";
import { assertLineSafe, type CartContents, cartEta, cartItemsView, cartTotal, cartWarnings, clearCart, lockCart, outOfArea, readCart } from "./cart";
import { cartNotice } from "./conditions";
import { CANCEL_WINDOW_SECONDS, orderHistory } from "./lifecycle";

const { confirmations, orderItems, orders, restaurants, users } = schema;

const newId = (prefix: string) => `${prefix}_${randomBytes(12).toString("base64url")}`;

type ReadyCart = CartContents & { restaurant: NonNullable<CartContents["restaurant"]>; total: number; eta: number };

/** Every rule that must hold for an order, except the budget. Runs at preview and again when placing. */
function assertOrderable(user: User, contents: CartContents): ReadyCart {
  const { restaurant, lines } = contents;
  const eta = cartEta(user, contents);
  if (!restaurant || eta === null) throw new CommerceError("CART_EMPTY", "The cart is empty.");
  if (!restaurant.isOpen) {
    throw new CommerceError("RESTAURANT_CLOSED", `${restaurant.name} is closed and can't take orders.`);
  }
  for (const line of lines) assertLineSafe(user, line);
  if (restaurant.city !== user.city) throw outOfArea(user, restaurant);
  return { restaurant, lines, total: cartTotal(lines), eta };
}

/** Fingerprint of what the user agreed to. If anything here changes, the confirmation no longer fits. */
function orderHash(user: User, { restaurant, lines }: ReadyCart): string {
  const items = lines.map(({ dish, quantity }) => [dish.id, quantity, dish.price]).sort();
  const agreed = [restaurant.id, items, user.city, user.address, user.diet, [...user.allergens].sort(), user.budget];
  return createHash("sha256").update(JSON.stringify(agreed)).digest("hex");
}

/** Each user has at most one open confirmation: a new one, or a placed order, voids the rest. */
async function voidOpenConfirmations(tx: Db, userId: string) {
  await tx.delete(confirmations).where(and(eq(confirmations.userId, userId), isNull(confirmations.usedAt)));
}

async function createConfirmation(tx: Db, userId: string, hash: string, needsSecond: boolean) {
  await voidOpenConfirmations(tx, userId);
  const [confirmation] = await tx
    .insert(confirmations)
    .values({
      id: newId("cnf"),
      userId,
      orderHash: hash,
      needsSecond,
      expiresAt: new Date(Date.now() + CONFIRMATION_TTL_MINUTES * 60_000),
    })
    .returning();
  return confirmation;
}

export async function previewOrder(user: User, maxTotal?: number): Promise<OrderPreview> {
  const notice = await cartNotice(user);
  const order = await db().transaction(async (tx) => {
    await lockCart(tx, user.id);
    return preview(tx, user, maxTotal);
  });
  return { ...order, conditions_changed: notice };
}

async function preview(tx: Db, user: User, maxTotal?: number): Promise<Omit<OrderPreview, "conditions_changed">> {
  const cart = assertOrderable(user, await readCart(tx, user.id));
  const { total } = cart;
  const highValue = total > HIGH_VALUE_LIMIT;

  const limit = maxTotal ?? user.budget;
  if (limit !== null && total > limit) {
    throw new CommerceError(
      "OVER_BUDGET",
      `The order costs ₹${total}, which is over the ₹${limit} ${maxTotal ? "limit for this order" : "budget"}. ` +
        `Ask the user to choose something cheaper or agree to spend more.` +
        (highValue ? ` It is also above ₹${HIGH_VALUE_LIMIT}, so it would need a second confirmation.` : ""),
      { total, limit, over_by: total - limit, above_high_value_limit: highValue, items: cartItemsView(cart.lines) },
    );
  }

  // Spending more than the saved budget is allowed, but it gets the same double check as a large order.
  const raisedBudget = user.budget !== null && total > user.budget;
  const needsSecond = highValue || raisedBudget;
  const confirmation = await createConfirmation(tx, user.id, orderHash(user, cart), needsSecond);
  return {
    confirmation_id: confirmation.id,
    expires_at: confirmation.expiresAt.toISOString(),
    restaurant: { restaurant_id: cart.restaurant.id, name: cart.restaurant.name },
    items: cartItemsView(cart.lines),
    total,
    eta_minutes: cart.eta,
    address: user.address,
    budget: user.budget,
    needs_second_confirmation: needsSecond,
    warnings: cartWarnings(user, cart),
    next_step: "Show this to the user and wait for a clear yes. Nothing has been ordered yet.",
  };
}

export async function placeOrder(userId: string, confirmationId: string): Promise<Order> {
  const outcome = await db().transaction(async (tx) => {
    await lockCart(tx, userId);
    // Read the profile inside the transaction, so a change made after the preview counts.
    const [user] = await tx.select().from(users).where(eq(users.id, userId));

    // One atomic update claims the id. Of two simultaneous calls, only one can get a row back.
    const now = new Date();
    const [confirmation] = await tx
      .update(confirmations)
      .set({ usedAt: now })
      .where(
        and(
          eq(confirmations.id, confirmationId),
          eq(confirmations.userId, userId),
          isNull(confirmations.usedAt),
          gt(confirmations.expiresAt, now),
        ),
      )
      .returning();
    if (!confirmation) throw await confirmationProblem(tx, userId, confirmationId);

    // Any error below rolls back the claim along with everything else.
    const cart = assertOrderable(user, await readCart(tx, userId));
    const hash = orderHash(user, cart);
    if (hash !== confirmation.orderHash) {
      throw new CommerceError("CART_CHANGED", "The cart, price or profile changed after the preview. Preview the order again.");
    }

    if (confirmation.needsSecond) {
      // Returned, not thrown: the first id must stay used and the second must be saved.
      return { second: await createConfirmation(tx, userId, hash, false), user, cart };
    }

    const [order] = await tx
      .insert(orders)
      .values({
        id: newId("ord"),
        userId,
        restaurantId: cart.restaurant.id,
        total: cart.total,
        address: user.address,
        etaMinutes: cart.eta,
        placedAt: now,
      })
      .returning();
    await tx.insert(orderItems).values(
      cart.lines.map(({ dish, quantity }) => ({
        orderId: order.id,
        dishId: dish.id,
        name: dish.name,
        unitPrice: dish.price,
        quantity,
      })),
    );
    await clearCart(tx, userId);
    await voidOpenConfirmations(tx, userId);
    return { order };
  });

  if (outcome.order) return getOrder(userId, outcome.order.id);

  const { second, user, cart } = outcome;
  const reason =
    cart.total > HIGH_VALUE_LIMIT ? `is above ₹${HIGH_VALUE_LIMIT}` : `is over the usual ₹${user.budget} budget`;
  throw new CommerceError(
    "SECOND_CONFIRMATION_REQUIRED",
    `Not ordered yet. ₹${cart.total} ${reason}, so ask the user to confirm once more. ` +
      `If they say yes, call place_order with the new confirmation id.`,
    { confirmation_id: second.id, expires_at: second.expiresAt.toISOString(), total: cart.total },
  );
}

async function confirmationProblem(tx: Db, userId: string, id: string): Promise<CommerceError> {
  const [row] = await tx
    .select()
    .from(confirmations)
    .where(and(eq(confirmations.id, id), eq(confirmations.userId, userId)));
  if (!row) return new CommerceError("CONFIRMATION_INVALID", "That confirmation id isn't valid, or a newer preview replaced it. Preview the order again.");
  if (row.usedAt) return new CommerceError("CONFIRMATION_USED", "That confirmation id was already used. Preview the order again.");
  return new CommerceError("CONFIRMATION_EXPIRED", "That confirmation id has expired. Preview the order again.");
}

type OrderRow = { order: typeof orders.$inferSelect; restaurantName: string };

async function toOrder({ order, restaurantName }: OrderRow): Promise<Order> {
  const items = await db().select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const history = orderHistory(order.placedAt, order.cancelledAt, new Date());
  const status = history[history.length - 1].status;
  return {
    order_id: order.id,
    status,
    restaurant: { restaurant_id: order.restaurantId, name: restaurantName },
    items: items.map((item) => ({
      dish_id: item.dishId,
      name: item.name,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      line_total: item.unitPrice * item.quantity,
    })),
    total: order.total,
    address: order.address,
    placed_at: order.placedAt.toISOString(),
    eta_minutes: order.etaMinutes,
    can_cancel: status === "PLACED" || status === "ACCEPTED",
    history,
  };
}

const selectOrders = () =>
  db()
    .select({ order: orders, restaurantName: restaurants.name })
    .from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId));

export async function listOrders(userId: string, limit = 20): Promise<Order[]> {
  const rows = await selectOrders().where(eq(orders.userId, userId)).orderBy(desc(orders.placedAt)).limit(limit);
  return Promise.all(rows.map(toOrder));
}

/** Without an id, returns the latest order. Another user's order looks the same as a missing one. */
export async function getOrder(userId: string, orderId?: string): Promise<Order> {
  if (!orderId) {
    const [latest] = await listOrders(userId, 1);
    if (!latest) throw new CommerceError("NOT_FOUND", "There are no orders yet.");
    return latest;
  }
  const [row] = await selectOrders().where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
  if (!row) throw new CommerceError("NOT_FOUND", `There is no order ${orderId}.`);
  return toOrder(row);
}

export async function cancelOrder(userId: string, orderId: string): Promise<Order> {
  const now = new Date();
  const [cancelled] = await db()
    .update(orders)
    .set({ cancelledAt: now })
    .where(
      and(
        eq(orders.id, orderId),
        eq(orders.userId, userId),
        isNull(orders.cancelledAt),
        gt(orders.placedAt, new Date(now.getTime() - CANCEL_WINDOW_SECONDS * 1000)),
      ),
    )
    .returning({ id: orders.id });
  const order = await getOrder(userId, orderId);
  if (!cancelled) {
    throw new CommerceError("CANNOT_CANCEL", `The order can't be cancelled because it is ${order.status}.`, {
      status: order.status,
    });
  }
  return order;
}
