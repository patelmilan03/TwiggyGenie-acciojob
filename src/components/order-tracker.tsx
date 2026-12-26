"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, messageOf } from "@/components/api";
import { CheckIcon, MinusIcon } from "@/components/icons";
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

  const times = new Map(order.history.map((entry) => [entry.status, entry.at]));
  // A cancelled order shows only what happened. Any other shows what is still to come as well.
  const steps = order.status === "CANCELLED" ? order.history.map((entry) => entry.status) : STEPS;
  return (
    <section aria-label={`Order from ${order.restaurant.name}`} className={`panel ${linked ? "my-3 max-w-md" : "self-start"}`}>
      <p className="font-display text-2xl leading-tight font-bold text-brand" aria-live="polite">
        {STATUS_TEXT[order.status]}
      </p>
      <p className="mt-1 flex items-baseline justify-between gap-4">
        <span>{order.restaurant.name}</span>
        <span className="font-semibold tabular-nums">{rupees(order.total)}</span>
      </p>
      <ol className="mt-4">
        {steps.map((step, i) => {
          const at = times.get(step);
          return (
            <li key={step} aria-current={step === order.status ? "step" : undefined} className="flex gap-3">
              <span aria-hidden className="flex flex-col items-center">
                <StepMark state={step === "CANCELLED" ? "cancelled" : at ? "done" : "ahead"} />
                {i < steps.length - 1 && <span className={`w-0.5 flex-1 transition-colors ${times.has(steps[i + 1]) ? "bg-brand" : "bg-line"}`} />}
              </span>
              <span className={`flex flex-1 items-baseline justify-between gap-4 pb-3 ${step === order.status ? "font-semibold" : "text-muted"}`}>
                <span>{STATUS_TEXT[step]}</span>
                {at ? (
                  <time dateTime={at} className="text-sm font-normal whitespace-nowrap text-muted">
                    {indianTime(at)}
                  </time>
                ) : (
                  <span className="sr-only">Still to come</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      {error && (
        <p role="alert" className="mt-2 text-sm text-chilli">
          {error}
        </p>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-3">
        {order.can_cancel && (
          <button type="button" className="btn-quiet" onClick={cancel} disabled={cancelling}>
            {cancelling ? "Cancelling" : "Cancel order"}
          </button>
        )}
        {linked && (
          <Link href={`/orders/${order.order_id}`} className="font-semibold text-brand underline">
            View order
          </Link>
        )}
      </div>
    </section>
  );
}

function StepMark({ state }: { state: "done" | "ahead" | "cancelled" }) {
  if (state === "ahead") return <span className="size-6 shrink-0 rounded-full border-2 border-line" />;
  return (
    <span className={`grid size-6 shrink-0 place-items-center rounded-full text-white ${state === "done" ? "bg-brand" : "bg-chilli"}`}>
      {state === "done" ? <CheckIcon className="size-3.5" /> : <MinusIcon className="size-3.5" />}
    </span>
  );
}
