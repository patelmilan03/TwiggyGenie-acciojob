import type { UIMessage } from "ai";
import { parseQuery } from "@/lib/commerce/query";
import { type Refusal, readToolOutput } from "./tool-output";

/**
 * Confirmation ids the customer has had a chance to see.
 *
 * The MCP server already refuses an order without a valid id. This adds the
 * chat's own rule: the id must come from before the customer's latest message,
 * so the model can't preview and place an order in the same turn.
 */
export function confirmableIds(messages: UIMessage[]): Set<string> {
  const lastUser = messages.findLastIndex((m) => m.role === "user");
  const ids = new Set<string>();
  for (const message of messages.slice(0, Math.max(lastUser, 0))) {
    if (message.role !== "assistant") continue;
    for (const part of message.parts) {
      if (!("output" in part)) continue;
      const { data, refusal } = readToolOutput(part.output);
      // A high-value order is refused once, with a second id in the details.
      const id = (data as { confirmation_id?: unknown } | undefined)?.confirmation_id ?? refusal?.details?.confirmation_id;
      if (typeof id === "string") ids.add(id);
    }
  }
  return ids;
}

/**
 * Whether the customer has agreed to spend this much. A limit within the
 * budget is always fine. Above it, the customer must have named the amount, or
 * have replied after being told that the order is over the budget. A reply
 * agrees to the total they were told, not to more.
 *
 * Without this, the model could raise max_total by itself to avoid a refusal.
 */
export function agreedToSpend(messages: UIMessage[], budget: number, maxTotal: number): boolean {
  if (maxTotal <= budget) return true;
  const lastUser = messages.findLastIndex((m) => m.role === "user");
  return messages.slice(0, lastUser + 1).some(({ role, parts }) =>
    parts.some((part) => {
      if (role === "user") return part.type === "text" && amountsIn(part.text).includes(maxTotal);
      const refusal = "output" in part ? readToolOutput(part.output).refusal : undefined;
      return refusal?.code === "OVER_BUDGET" && maxTotal <= Number(refusal.details?.total);
    }),
  );
}

/**
 * Whether the customer has just been told that their cart belongs to another
 * restaurant, and has replied. Without this, the model could empty the cart by
 * itself, together with the dishes that friends added through a group link.
 */
export function agreedToReplaceCart(messages: UIMessage[]): boolean {
  const lastUser = messages.findLastIndex((m) => m.role === "user");
  const reply = messages[lastUser - 1];
  return (
    reply?.role === "assistant" &&
    reply.parts.some((part) => "output" in part && readToolOutput(part.output).refusal?.code === "CART_RESTAURANT_CONFLICT")
  );
}

/**
 * An allergy in the customer's latest message that no dish is labelled for, such
 * as sesame. The server refuses to search with it, but only if the model passes it on.
 */
export function uncheckableAllergy(messages: UIMessage[]): string | undefined {
  const latest = messages.findLast((m) => m.role === "user");
  const text = latest?.parts.map((part) => (part.type === "text" ? part.text : "")).join(" ") ?? "";
  return parseQuery(text.match(/\ballergic to\b[^.!?\n]*/i)?.[0]).uncheckable[0];
}

/** Every dish id in a tool result, the cart or past orders. */
export const dishIdsIn = (value: unknown): string[] => JSON.stringify(value ?? null).match(/\bD\d{4}\b/g) ?? [];

/** Dish ids that the customer wrote or a tool returned. Ids that only the model wrote don't count, because it may have guessed them. */
export const dishIdsShown = (messages: UIMessage[]): string[] =>
  messages.flatMap(({ role, parts }) => parts.flatMap((part) => dishIdsIn(role === "user" ? part : "output" in part && part.output)));

export const UNKNOWN_DISH: Refusal = {
  code: "UNKNOWN_DISH",
  message: "That dish id did not come from a tool result, so nothing changed. Call search_restaurants or get_menu, then use an id it returns.",
};

const amountsIn = (text: string) => (text.replace(/(\d),(?=\d)/g, "$1").match(/\d+/g) ?? []).map(Number);

export const CONFIRMATION_NEEDED: Refusal = {
  code: "USER_CONFIRMATION_NEEDED",
  message:
    "The customer has not confirmed this preview yet. Show them the summary and ask for a yes. Place the order only after they reply.",
};
