import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { z } from "zod";
import { changeCart, viewCart } from "../commerce/cart";
import { cartNotice } from "../commerce/conditions";
import { cancelOrder, getOrder, placeOrder, previewOrder } from "../commerce/orders";
import { getMenu, searchRestaurants } from "../commerce/search";
import { type ToolName, toolContracts } from "../contracts";
import { CommerceError } from "../errors";
import type { User } from "../users";

type Input<T extends ToolName> = z.output<(typeof toolContracts)[T]["input"]>;
type Output<T extends ToolName> = z.output<(typeof toolContracts)[T]["output"]>;

const handlers: { [T in ToolName]: (user: User, input: Input<T>) => Promise<Output<T>> } = {
  // An assistant asked for suggestions may never look at the cart, so the search tells it.
  search_restaurants: async (user, input) => {
    const [found, conditions_changed] = await Promise.all([searchRestaurants(user, input), cartNotice(user)]);
    return { ...found, conditions_changed };
  },
  get_menu: (user, { restaurant_id }) => getMenu(user, restaurant_id),
  add_to_cart: changeCart,
  view_cart: viewCart,
  preview_order: (user, { max_total }) => previewOrder(user, max_total),
  place_order: (user, { confirmation_id }) => placeOrder(user.id, confirmation_id),
  track_order: (user, { order_id }) => getOrder(user.id, order_id),
  cancel_order: (user, { order_id }) => cancelOrder(user.id, order_id),
};

const READ_ONLY: ToolName[] = ["search_restaurants", "get_menu", "view_cart", "track_order"];

const INSTRUCTIONS = `Twiggy delivers food in six Indian cities. Prices are in rupees.
The user's diet, allergens, address and budget come from their profile and are enforced by the server.
Order flow: search_restaurants, add_to_cart, preview_order, show the preview, wait for a clear yes, place_order.
If conditions_changed is set, the time or weather has changed since the user last touched their cart: tell them, and ask before you change it.
If a request is refused, tell the user why and offer a safe alternative. Never work around a refusal.`;

/** A server for one user. The user comes from the bearer token, never from a tool argument. */
export function createTwiggyServer(user: User): McpServer {
  const server = new McpServer({ name: "twiggy", version: "1.0.0" }, { instructions: INSTRUCTIONS });
  for (const name of Object.keys(toolContracts) as ToolName[]) register(server, user, name);
  return server;
}

function register<T extends ToolName>(server: McpServer, user: User, name: T) {
  const { title, description, input, output } = toolContracts[name];
  const run = handlers[name] as (user: User, input: unknown) => Promise<Output<T>>;
  server.registerTool(
    name,
    {
      title,
      description,
      inputSchema: input,
      outputSchema: output,
      annotations: {
        readOnlyHint: READ_ONLY.includes(name),
        destructiveHint: name === "place_order" || name === "cancel_order",
        openWorldHint: false,
      },
    },
    async (args: unknown) => {
      try {
        return result(await run(user, args));
      } catch (error) {
        return refusal(name, error);
      }
    },
  );
}

const result = (data: Record<string, unknown>): CallToolResult => ({
  structuredContent: data,
  content: [{ type: "text", text: JSON.stringify(data) }],
});

function refusal(name: ToolName, error: unknown): CallToolResult {
  if (!(error instanceof CommerceError)) console.error(`${name} failed:`, error);
  const known =
    error instanceof CommerceError ? error : new CommerceError("INTERNAL", "Something went wrong on our side. Please try again.");
  // Text only: clients check structuredContent against the tool's output schema, and a refusal would fail that check.
  return { content: [{ type: "text", text: JSON.stringify({ error: known.toJSON() }) }], isError: true };
}
