import type { OrderStatus } from "../domain";

/**
 * The order-status simulator. A status is worked out from the time since the
 * order was placed, so it needs no background worker and never gets stuck.
 * A delivery takes 7 minutes here, whatever the quoted ETA, so it can be demoed.
 */
const TIMELINE: { status: OrderStatus; afterSeconds: number }[] = [
  { status: "PLACED", afterSeconds: 0 },
  { status: "ACCEPTED", afterSeconds: 20 },
  { status: "PREPARING", afterSeconds: 120 },
  { status: "OUT_FOR_DELIVERY", afterSeconds: 240 },
  { status: "DELIVERED", afterSeconds: 420 },
];

/** An order can be cancelled until the kitchen starts preparing it. */
export const CANCEL_WINDOW_SECONDS = TIMELINE.find((step) => step.status === "PREPARING")!.afterSeconds;

export type StatusEvent = { status: OrderStatus; at: string };

export function orderHistory(placedAt: Date, cancelledAt: Date | null, now: Date): StatusEvent[] {
  const end = cancelledAt ?? now;
  const events = TIMELINE.map(({ status, afterSeconds }) => ({
    status,
    at: new Date(placedAt.getTime() + afterSeconds * 1000),
  }))
    // PLACED is always there, even if the clocks of two servers differ slightly.
    .filter(({ status, at }) => status === "PLACED" || at <= end)
    .map(({ status, at }) => ({ status, at: at.toISOString() }));
  return cancelledAt ? [...events, { status: "CANCELLED", at: cancelledAt.toISOString() }] : events;
}
