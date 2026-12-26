"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, api, messageOf } from "@/components/api";
import { CartTicket } from "@/components/cart-ticket";
import { rupees } from "@/components/format";
import type { Cart, Order, OrderPreview } from "@/lib/contracts";

/** The API sends lines in a fixed order, so equal carts give equal text. */
const sameItems = (a: Pick<Cart, "items" | "total">, b: Pick<Cart, "items" | "total">) =>
  a.total === b.total && JSON.stringify(a.items) === JSON.stringify(b.items);

const showWhole = (element: HTMLElement | null) => element?.scrollIntoView({ block: "nearest", behavior: "smooth" });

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
      if (!next) {
        // The cart may have changed in another tab, in the chat or through a group link.
        const latest = await api<Cart>("/api/cart").catch(() => cart);
        setError(sameItems(latest, cart) ? messageOf(e) : "Your cart changed since you opened this page. Check it, then place the order.");
        setCart(latest);
      }
      setBusy(false);
    }
  }

  const overBudget = cart.budget !== null && cart.total > cart.budget;

  /** The button names the total, so pressing it agrees to that amount even when it is over the budget. */
  const place = () =>
    run(async () => {
      const preview = await api<OrderPreview>("/api/orders/preview", "POST", overBudget ? { max_total: cart.total } : {});
      if (!sameItems(preview, cart)) throw new Error("The cart on screen is out of date.");
      await placeWith(preview.confirmation_id);
    });
  const placeAgain = () => run(async () => placeWith(secondId!));

  return (
    <div className="page">
      <h1 className="page-title">Review your order</h1>
      <div className="mt-6 grid gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,30rem)_20rem]">
        <CartTicket
          cart={cart}
          busy={busy}
          onChange={(next) => {
            setCart(next);
            setSecondId(undefined); // the old confirmation no longer matches the cart
          }}
        />
        <div className="space-y-5 lg:pt-8">
          <p>
            Delivering to <strong>{address}</strong>
          </p>
          {error && (
            <p role="alert" className="rounded-xl bg-chilli-soft px-4 py-3 text-chilli">
              {error}
            </p>
          )}
          {secondId ? (
            <div ref={showWhole} role="alert" className="scroll-mb-6 space-y-3 rounded-2xl bg-sun-soft p-5">
              <p>
                {overBudget && cart.budget !== null ? `This is ${rupees(cart.total - cart.budget)} over your usual budget.` : "This is a big order."}{" "}
                The total is <strong>{rupees(cart.total)}</strong>. Are you sure?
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
          {cart.items.length === 0 && (
            <div className="flex flex-wrap gap-2">
              <Link href="/chat" className="btn-brand">
                Ask Genie
              </Link>
              <Link href="/restaurants" className="btn-quiet">
                See restaurants
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
