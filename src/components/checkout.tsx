"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, api, messageOf } from "@/components/api";
import { CartTicket } from "@/components/cart-ticket";
import { rupees } from "@/components/format";
import type { Cart, Order, OrderPreview } from "@/lib/contracts";

/** Ordering without the chat. It uses the same preview and confirmation id as Genie. */
export function Checkout({ initialCart, address }: { initialCart: Cart; address: string }) {
  const router = useRouter();
  const [cart, setCart] = useState(initialCart);
  const [secondId, setSecondId] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function placeWith(confirmationId: string) {
    const order = await api<Order>("/api/orders", "POST", { confirmation_id: confirmationId });
    router.push(`/orders/${order.order_id}`);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (e) {
      const next = e instanceof ApiError && e.code === "SECOND_CONFIRMATION_REQUIRED" ? e.details.confirmation_id : undefined;
      setSecondId(typeof next === "string" ? next : undefined);
      if (!next) setError(messageOf(e));
      setBusy(false);
    }
  }

  const overBudget = cart.budget !== null && cart.total > cart.budget;

  /** The button names the total, so pressing it agrees to that amount even when it is over the budget. */
  const place = () =>
    run(async () => placeWith((await api<OrderPreview>("/api/orders/preview", "POST", overBudget ? { max_total: cart.total } : {})).confirmation_id));
  const placeAgain = () => run(async () => placeWith(secondId!));

  return (
    <div className="mx-auto w-full max-w-lg space-y-5 px-4 py-8">
      <h1 className="text-4xl font-extrabold tracking-tight">Review your order</h1>
      <CartTicket
        cart={cart}
        busy={busy}
        onChange={(next) => {
          setCart(next);
          setSecondId(undefined); // the old confirmation no longer matches the cart
        }}
      />
      <p>
        Delivering to <strong>{address}</strong>
      </p>
      {error && (
        <p role="alert" className="rounded-lg bg-chilli-soft px-4 py-3 text-chilli">
          {error}
        </p>
      )}
      {secondId ? (
        <div role="alert" className="space-y-3 rounded-xl border-2 border-marigold bg-marigold-soft p-4">
          <p>
            {overBudget && cart.budget !== null ? `This is ${rupees(cart.total - cart.budget)} over your usual budget.` : "This is a big order."} The total is{" "}
            <strong>{rupees(cart.total)}</strong>. Are you sure?
          </p>
          <button type="button" className="btn-primary w-full" disabled={busy} onClick={() => void placeAgain()}>
            Yes, place it for {rupees(cart.total)}
          </button>
        </div>
      ) : (
        cart.items.length > 0 && (
          <button type="button" className="btn-primary w-full" disabled={busy} onClick={() => void place()}>
            Place order for {rupees(cart.total)}
          </button>
        )
      )}
    </div>
  );
}
