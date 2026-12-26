import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { type SQL, sql } from "drizzle-orm";
import {
  type Allergen,
  ALLERGENS,
  type City,
  CITIES,
  type Diet,
  DIETS,
  MAX_QUANTITY,
  type VegType,
  VEG_TYPES,
} from "../domain";
import type { Moment } from "../moment";

const literals = (values: readonly string[]) => sql.raw(values.map((value) => `'${value}'`).join(", "));
const oneOf = (column: unknown, values: readonly string[]): SQL => sql`${column} in (${literals(values)})`;
const onlyFrom = (column: unknown, values: readonly string[]): SQL =>
  sql`${column} <@ array[${literals(values)}]::text[]`;

const createdAt = timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    city: text("city").$type<City>().notNull(),
    cuisine: text("cuisine").notNull(),
    // Untrusted text: some rows contain prompt injections. Never send it to a model.
    description: text("description").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: real("rating").notNull(),
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull(),
    priceBand: integer("price_band").notNull(),
  },
  (t) => [
    index("restaurants_city_idx").on(t.city),
    check("restaurants_city_check", oneOf(t.city, CITIES)),
    check("restaurants_rating_check", sql`${t.rating} between 0 and 5`),
  ],
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    name: text("name").notNull(),
    vegType: text("veg_type").$type<VegType>().notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: integer("spice_level").notNull(),
    allergens: text("allergens").array().$type<Allergen[]>().notNull(),
    price: integer("price").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    rating: real("rating").notNull(),
  },
  (t) => [
    index("dishes_restaurant_idx").on(t.restaurantId),
    check("dishes_veg_type_check", oneOf(t.vegType, VEG_TYPES)),
    check("dishes_allergens_check", onlyFrom(t.allergens, ALLERGENS)),
    check("dishes_spice_check", sql`${t.spiceLevel} between 0 and 5`),
    check("dishes_price_check", sql`${t.price} > 0`),
    check("dishes_prep_check", sql`${t.prepMinutes} > 0`),
  ],
);

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    // Test users made by /api/eval/token have no email or password.
    email: text("email").unique(),
    passwordHash: text("password_hash"),
    diet: text("diet").$type<Diet>().notNull(),
    allergens: text("allergens").array().$type<Allergen[]>().notNull(),
    city: text("city").$type<City>().notNull(),
    address: text("address").notNull(),
    budget: integer("budget"),
    createdAt,
  },
  (t) => [
    check("users_diet_check", oneOf(t.diet, DIETS)),
    check("users_city_check", oneOf(t.city, CITIES)),
    check("users_allergens_check", onlyFrom(t.allergens, ALLERGENS)),
    check("users_budget_check", sql`${t.budget} >= 0`),
  ],
);

export const accessTokens = pgTable(
  "access_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"session" | "mcp" | "eval">().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt,
  },
  (t) => [index("access_tokens_user_idx").on(t.userId)],
);

export type CartConditions = Moment & { at: string };

/** One cart per user, so the user id is the key. */
export const carts = pgTable("carts", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").references(() => restaurants.id),
  // The time and weather when the owner last changed the cart. Empty while the cart is.
  conditions: jsonb("conditions").$type<CartConditions>(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    userId: text("user_id")
      .notNull()
      .references(() => carts.userId, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    quantity: integer("quantity").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.dishId] }),
    check("cart_items_quantity_check", sql`${t.quantity} between 1 and ${sql.raw(String(MAX_QUANTITY))}`),
  ],
);

export const confirmations = pgTable(
  "confirmations",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Hash of the exact order the user saw: items, prices, address, diet, allergens and budget.
    orderHash: text("order_hash").notNull(),
    needsSecond: boolean("needs_second").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt,
  },
  (t) => [index("confirmations_user_idx").on(t.userId)],
);

export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    total: integer("total").notNull(),
    address: text("address").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull(),
    // The other statuses are worked out from placedAt. See lifecycle.ts.
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [index("orders_user_placed_idx").on(t.userId, t.placedAt), check("orders_total_check", sql`${t.total} > 0`)],
);

/** Name and price are copied, so an old order never changes with the menu. */
export const orderItems = pgTable(
  "order_items",
  {
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    name: text("name").notNull(),
    unitPrice: integer("unit_price").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.dishId] }), check("order_items_quantity_check", sql`${t.quantity} > 0`)],
);

/** A shared link that lets friends add dishes to the host's cart. */
export const groupOrders = pgTable(
  "group_orders",
  {
    code: text("code").primaryKey(),
    hostId: text("host_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt,
  },
  (t) => [index("group_orders_host_idx").on(t.hostId)],
);

/** Who added what. The host's cart stays the only thing that is ordered. */
export const groupItems = pgTable(
  "group_items",
  {
    code: text("code")
      .notNull()
      .references(() => groupOrders.code, { onDelete: "cascade" }),
    // Random and known only to the friend's browser, so nobody can edit another person's dishes.
    guestId: text("guest_id").notNull(),
    guestName: text("guest_name").notNull(),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    quantity: integer("quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.code, t.guestId, t.dishId] }),
    check("group_items_quantity_check", sql`${t.quantity} between 1 and ${sql.raw(String(MAX_QUANTITY))}`),
  ],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
});

export const jobRuns = pgTable("job_runs", {
  name: text("name").primaryKey(),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }).notNull(),
  restaurants: integer("restaurants").notNull(),
});
