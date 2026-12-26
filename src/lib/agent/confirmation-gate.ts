import type { UIMessage } from "ai";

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
      if ("output" in part) collectIds(part.output, ids);
    }
  }
  return ids;
}

function collectIds(value: unknown, ids: Set<string>): void {
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (key === "confirmation_id" && typeof child === "string") ids.add(child);
    else collectIds(child, ids);
  }
}

export const CONFIRMATION_NEEDED = {
  code: "USER_CONFIRMATION_NEEDED",
  message:
    "The customer has not confirmed this preview yet. Show them the summary and ask for a yes. Place the order only after they reply.",
};
