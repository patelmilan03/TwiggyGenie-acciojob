import { type DynamicToolUIPart, type UIMessage, isToolUIPart } from "ai";
import { rupees, STATUS_TEXT } from "@/components/format";
import { type Refusal, readToolOutput } from "@/lib/agent/tool-output";
import type { Cart, Menu, Order, OrderPreview, SearchResult, ToolName } from "@/lib/contracts";

type Results = {
  search_restaurants: SearchResult;
  get_menu: Menu;
  add_to_cart: Cart;
  view_cart: Cart;
  preview_order: OrderPreview;
  place_order: Order;
  track_order: Order;
  cancel_order: Order;
};

export type ToolRun = {
  id: string;
  name: ToolName;
  input: Record<string, unknown>;
  state: "running" | "done" | "refused";
  data?: unknown;
  refusal?: Refusal;
};

/** Reads one tool call from a chat message into a simple shape. */
export function toToolRun(part: UIMessage["parts"][number]): ToolRun | null {
  if (!isToolUIPart(part)) return null;
  const tool = part as DynamicToolUIPart;
  const base = {
    id: tool.toolCallId,
    name: tool.toolName as ToolName,
    input: (tool.input ?? {}) as Record<string, unknown>,
  };
  if (tool.state === "output-error") {
    return { ...base, state: "refused", refusal: { code: "FAILED", message: "This step didn't go through." } };
  }
  if (tool.state !== "output-available") return { ...base, state: "running" };

  const { data, refusal } = readToolOutput(tool.output);
  return { ...base, state: refusal ? "refused" : "done", data, refusal };
}

export function dataOf<T extends ToolName>(run: ToolRun, name: T): Results[T] | undefined {
  return run.name === name && run.state === "done" ? (run.data as Results[T] | undefined) : undefined;
}

export const toolRuns = (message: UIMessage): ToolRun[] => message.parts.flatMap((part) => toToolRun(part) ?? []);

const RUNNING: Record<ToolName, string> = {
  search_restaurants: "Searching restaurants",
  get_menu: "Reading the menu",
  add_to_cart: "Updating the cart",
  view_cart: "Checking the cart",
  preview_order: "Pricing the order",
  place_order: "Placing the order",
  track_order: "Checking the order",
  cancel_order: "Cancelling the order",
};

/** Refusals whose own message is an instruction to the model, in words for the customer. */
const REFUSED: Record<string, string> = {
  USER_CONFIRMATION_NEEDED: "Waiting for your yes before ordering",
  SECOND_CONFIRMATION_REQUIRED: "Needs a second yes before ordering",
  OVER_BUDGET: "The order is over your budget",
  CART_RESTAURANT_CONFLICT: "Your cart is from another restaurant, so nothing changed",
  ALLERGEN_UNKNOWN: "The menus have no label for that allergy",
  UNKNOWN_DISH: "Checking the menu before adding anything",
  CART_CHANGED: "The cart changed, so it needs a new preview",
  CONFIRMATION_EXPIRED: "That preview expired",
};

/** One plain line for each step in the trace. */
export function describe(run: ToolRun): string {
  if (run.state === "running") return RUNNING[run.name] ?? "Working";
  if (run.refusal) return REFUSED[run.refusal.code] ?? run.refusal.message;

  const search = dataOf(run, "search_restaurants");
  if (search) {
    if (search.total_restaurants === 0) return search.no_match_reason ?? "No open restaurant matches";
    return `Found ${search.total_restaurants} open ${search.total_restaurants === 1 ? "restaurant" : "restaurants"}`;
  }
  const menu = dataOf(run, "get_menu");
  if (menu) return `Read the menu of ${menu.restaurant.name}`;
  const cart = dataOf(run, "add_to_cart") ?? dataOf(run, "view_cart");
  if (cart) {
    const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
    return count === 0 ? "The cart is empty" : `Cart has ${count} ${count === 1 ? "item" : "items"}, ${rupees(cart.total)}`;
  }
  const preview = dataOf(run, "preview_order");
  if (preview) return `Priced the order at ${rupees(preview.total)}`;
  const order = dataOf(run, "place_order") ?? dataOf(run, "track_order") ?? dataOf(run, "cancel_order");
  if (order) return run.name === "place_order" ? `Placed the order for ${rupees(order.total)}` : STATUS_TEXT[order.status];
  return "Done";
}
