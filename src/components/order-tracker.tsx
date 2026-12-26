"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, messageOf } from "@/components/api";
import { indianTime, rupees, STATUS_TEXT } from "@/components/format";
import type { Order } from "@/lib/contracts";
import type { OrderStatus } from "@/lib/domain";

const STEPS: OrderStatus[] = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const finished = (order: Order) => order.status === "DELIVERED" || order.status === "CANCELLED";

/** Follows an order live. The server pushes each status change. */
export function OrderTracker({ initial, linked = true }: { initial: Order; linked?: boolean }) {
  const [order, setOrder] = useState(initial);
  const [error, setError] = useState<string>();
  const [cancelling, setCancelling] = useState(false);
  const done = finished(order);
  const id = initial.order_id;

  useEffect(() => {
    if (done) return;
    const events = new EventSource(`/api/orders/${encodeURIComponent(id)}/events`);
    events.onmessage = (event) => setOrder(JSON.parse(event.data) as Order);
    return () => events.close();
  }, [id, done]);

  async function cancel() {
    setCancelling(true);
    setError(undefined);
    try {
      setOrder(await api<Order>(`/api/orders/${encodeURIComponent(id)}/cancel`, "POST"));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setCancelling(false);
    }
  }

  const reached = STEPS.indexOf(order.status);
  return (
    <section aria-label={`Order from ${order.restaurant.name}`} className="my-3 max-w-md rounded-xl border border-line bg-card p-4">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-lg font-bold">{order.restaurant.name}</h3>
        <span className="font-semibold tabular-nums">{rupees(order.total)}</span>
      </div>
      <p className="mt-1 font-semibold text-leaf" aria-live="polite">
        {STATUS_TEXT[order.status]}
      </p>
      {order.status !== "CANCELLED" && (
        <ol className="mt-3 flex gap-1" aria-hidden>
          {STEPS.map((step, i) => (
            <li key={step} className={`h-2 flex-1 rounded-full ${i <= reached ? "bg-leaf" : "bg-line"}`} />
          ))}
        </ol>
      )}
      <ul className="mt-3 space-y-1 text-sm">
        {order.history.map((entry) => (
          <li key={entry.status} className="flex justify-between gap-4 text-muted">
            <span>{STATUS_TEXT[entry.status]}</span>
            <time dateTime={entry.at}>{indianTime(entry.at)}</time>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-2 text-sm text-chilli">{error}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {order.can_cancel && (
          <button type="button" className="btn-quiet" onClick={cancel} disabled={cancelling}>
            {cancelling ? "Cancelling" : "Cancel order"}
          </button>
        )}
        {linked && (
          <Link href={`/orders/${order.order_id}`} className="font-semibold text-leaf underline underline-offset-4">
            View order
          </Link>
        )}
      </div>
    </section>
  );
}
