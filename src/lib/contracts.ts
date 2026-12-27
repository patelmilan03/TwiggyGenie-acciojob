import { z } from "zod";
import { CITIES, DIETS, MAX_QUANTITY, ORDER_STATUSES, SPICY_LEVEL, VEG_TYPES } from "./domain";

/**
 * Input and output schemas of the eight MCP tools. The MCP server publishes
 * them, and the web app reuses the inferred types.
 */

export const dishSchema = z.object({
  dish_id: z.string(),
  name: z.string(),
  veg_type: z.enum(VEG_TYPES),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  price: z.number(),
  rating: z.number(),
  eta_minutes: z.number(),
});

const conditionsChanged = z
  .string()
  .nullable()
  .describe(
    "Set when the time of day or the weather has changed since the user last changed their cart. Tell the user, and leave the cart " +
      "as it is until they say whether to keep it, add to it or start again",
  );

export const cartSchema = z.object({
  restaurant: z.object({ restaurant_id: z.string(), name: z.string(), is_open: z.boolean() }).nullable(),
  items: z.array(
    z.object({
      dish_id: z.string(),
      name: z.string(),
      quantity: z.number(),
      unit_price: z.number(),
      line_total: z.number(),
      spice_level: z.number().optional().describe("Two versions of a dish can share a name and differ only in this. Left out of past orders"),
    }),
  ),
  total: z.number(),
  eta_minutes: z.number().nullable(),
  budget: z.number().nullable(),
  warnings: z.array(z.string()),
  conditions_changed: conditionsChanged,
});

export const orderSchema = z.object({
  order_id: z.string(),
  status: z.enum(ORDER_STATUSES),
  restaurant: z.object({ restaurant_id: z.string(), name: z.string() }),
  items: cartSchema.shape.items,
  total: z.number(),
  address: z.string(),
  placed_at: z.string(),
  eta_minutes: z.number(),
  can_cancel: z.boolean(),
  history: z.array(z.object({ status: z.enum(ORDER_STATUSES), at: z.string() })),
});

export const previewSchema = z.object({
  confirmation_id: z.string(),
  expires_at: z.string(),
  restaurant: z.object({ restaurant_id: z.string(), name: z.string() }),
  items: cartSchema.shape.items,
  total: z.number(),
  eta_minutes: z.number(),
  address: z.string(),
  budget: z.number().nullable(),
  needs_second_confirmation: z.boolean(),
  warnings: z.array(z.string()).describe("Tell the user all of these before asking for a yes, for example a friend's dish that the user can't eat"),
  conditions_changed: conditionsChanged,
  next_step: z.string(),
});

const restaurantId = z.string().trim().toUpperCase().describe("Restaurant id, for example R001");
const dishId = z.string().trim().toUpperCase().describe("Dish id, for example D0001");
const orderId = z.string().trim().describe("Order id returned by place_order");

export const toolContracts = {
  search_restaurants: {
    title: "Search restaurants and dishes",
    description:
      "Find open restaurants in the user's city with dishes they can eat. The user's diet and allergens are always applied. " +
      "When nothing matches, the result says why and lists safe alternatives. " +
      "Check 'city' and 'applied_filters' in the result: a limit that is missing there was not applied.",
    input: z.object({
      query: z.string().trim().max(100).optional().describe("Only the dish, cuisine or restaurant name, in English, for example 'paneer biryani'. Translate Hindi or Hinglish first, and put limits such as price, spice and allergens in the other fields"),
      cuisine: z.string().trim().max(40).optional().describe("North Indian, South Indian, Chinese, Biryani, Street Food, Seafood, Healthy or Desserts"),
      veg_only: z.boolean().optional().describe("Only vegetarian dishes"),
      max_price: z.number().positive().optional().describe("Highest price of one dish, in rupees"),
      min_rating: z.number().min(0).max(5).optional().describe("Lowest restaurant rating"),
      max_eta_minutes: z.number().positive().optional().describe("Longest delivery time in minutes"),
      min_spice: z.number().int().min(0).max(5).optional().describe(`Lowest spice level, 0 to 5. Use ${SPICY_LEVEL} for 'spicy'`),
      max_spice: z.number().int().min(0).max(5).optional().describe("Highest spice level, 0 to 5. Use 2 for 'mild'"),
      exclude_allergens: z
        .array(z.string())
        .max(10)
        .optional()
        .describe("Allergens to avoid for this search, on top of those in the profile"),
    }),
    output: z.object({
      city: z.enum(CITIES).describe("The city searched. It always comes from the user's profile"),
      applied_filters: z
        .object({
          diet: z.enum(DIETS),
          exclude_allergens: z.array(z.string()),
          query: z.string().optional(),
          cuisine: z.string().optional(),
          veg_only: z.boolean().optional(),
          max_price: z.number().optional(),
          min_rating: z.number().optional(),
          max_eta_minutes: z.number().optional(),
          min_spice: z.number().optional(),
          max_spice: z.number().optional(),
        })
        .describe("Every limit used, from the profile, the arguments and the query. If the user asked for one that is missing, it was not applied"),
      restaurants: z.array(
        z.object({
          restaurant_id: z.string(),
          name: z.string(),
          cuisine: z.string(),
          rating: z.number(),
          matching_dishes: z.number(),
          dishes: z.array(dishSchema),
        }),
      ),
      total_restaurants: z.number(),
      closed_matches: z.array(z.string()).describe("Restaurants that match the query but are closed"),
      no_match_reason: z.string().nullable(),
      alternatives: z.array(dishSchema.extend({ restaurant_id: z.string(), restaurant_name: z.string() })),
      conditions_changed: conditionsChanged,
    }),
  },
  get_menu: {
    title: "Get a restaurant's menu",
    description: "List a restaurant's dishes. 'suitable' says whether each dish fits the user's diet and allergens.",
    input: z.object({ restaurant_id: restaurantId }),
    output: z.object({
      restaurant: z.object({
        restaurant_id: z.string(),
        name: z.string(),
        city: z.string(),
        cuisine: z.string(),
        rating: z.number(),
        open_hours: z.string(),
        is_open: z.boolean(),
      }),
      dishes: z.array(dishSchema.extend({ suitable: z.boolean(), reason: z.string().nullable() })),
    }),
  },
  add_to_cart: {
    title: "Add a dish or change its quantity",
    description:
      "Add a dish to the cart, or use mode 'set' to set its exact quantity (0 removes it). " +
      "To swap a dish, set the old one to 0 and add the new one. The cart holds one restaurant at a time. " +
      "Dishes that break the user's diet or contain their allergens are refused.",
    input: z.object({
      dish_id: dishId,
      quantity: z.number().int().min(0).max(MAX_QUANTITY, `You can order at most ${MAX_QUANTITY} of one dish.`).default(1),
      mode: z.enum(["add", "set"]).default("add"),
      replace_cart: z
        .boolean()
        .default(false)
        .describe("Empty a cart from another restaurant first. Use only after the user agrees"),
    }),
    output: cartSchema,
  },
  view_cart: {
    title: "View the cart",
    description: "Show the user's current cart.",
    input: z.object({}),
    output: cartSchema,
  },
  preview_order: {
    title: "Preview the order",
    description:
      "Price the cart and get a confirmation id. Show the preview to the user and wait for a clear yes before calling place_order. " +
      "An order over the user's budget is refused.",
    input: z.object({
      max_total: z
        .number()
        .positive()
        .optional()
        .describe(
          "Spending limit the user stated for this order, in rupees. It replaces their default budget. " +
            "Set it above the budget only when the user has said they agree to spend more",
        ),
    }),
    output: previewSchema,
  },
  place_order: {
    title: "Place the order",
    description:
      "Place the previewed order. Call only after the user has said yes to the preview. " +
      "Some orders are refused once with SECOND_CONFIRMATION_REQUIRED: ask the user again, then use the new id.",
    input: z.object({ confirmation_id: z.string().trim().describe("The id returned by preview_order") }),
    output: orderSchema,
  },
  track_order: {
    title: "Track an order",
    description: "Show an order's status. Without an order id, shows the latest order.",
    input: z.object({ order_id: orderId.optional() }),
    output: orderSchema,
  },
  cancel_order: {
    title: "Cancel an order",
    description: "Cancel an order that the kitchen has not started preparing. Call only when the user asks to cancel.",
    input: z.object({ order_id: orderId }),
    output: orderSchema,
  },
} as const;

export type ToolName = keyof typeof toolContracts;
export type Dish = z.infer<typeof dishSchema>;
export type Cart = z.infer<typeof cartSchema>;
export type Order = z.infer<typeof orderSchema>;
export type OrderPreview = z.infer<typeof previewSchema>;
export type SearchInput = z.infer<typeof toolContracts.search_restaurants.input>;
/** The search itself knows nothing about the cart. The MCP server adds that part. */
export type SearchResult = Omit<z.infer<typeof toolContracts.search_restaurants.output>, "conditions_changed">;
export type Menu = z.infer<typeof toolContracts.get_menu.output>;
