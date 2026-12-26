import type { UIMessage } from "ai";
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

export const CONFIRMATION_NEEDED: Refusal = {
  code: "USER_CONFIRMATION_NEEDED",
  message:
    "The customer has not confirmed this preview yet. Show them the summary and ask for a yes. Place the order only after they reply.",
};
