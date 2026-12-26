"use client";

import { useState } from "react";
import { api, messageOf } from "@/components/api";
import { rupees } from "@/components/format";
import type { Cart } from "@/lib/contracts";

type Props = { cart: Cart | null; busy?: boolean; onChange: (cart: Cart) => void; onCheckout?: () => void };

export function CartTicket({ cart, busy = false, onChange, onCheckout }: Props) {
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  if (busy && error) setError(undefined); // the customer has moved on to ordering or chatting

  async function setQuantity(dishId: string, quantity: number) {
    setSaving(true);
    setError(undefined);
    try {
      onChange(await api<Cart>("/api/cart", "POST", { dish_id: dishId, quantity, mode: "set" }));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setSaving(false);
    }
  }

  const locked = busy || saving;
  return (
    <section aria-label="Your cart" className="ticket rounded-t-xl px-5 pt-5">
      <h2 className="text-xl font-bold">Your cart</h2>
      {!cart || cart.items.length === 0 ? (
        <p className="mt-2 text-muted">Nothing here yet. Tell Genie what you&apos;re craving, or pick a dish from a menu.</p>
      ) : (
        <>
          <p className="mt-0.5 text-muted">from {cart.restaurant?.name}</p>
          <ul className="mt-4 divide-y divide-dashed divide-line border-y border-dashed border-line">
            {cart.items.map((item) => (
              <li key={item.dish_id} className="py-3">
                <div className="flex justify-between gap-3">
                  <span className="font-medium">{item.name}</span>
                  <span className="tabular-nums">{rupees(item.line_total)}</span>
                </div>
                <div className="mt-1 flex items-center gap-1">
                  <Step label={`One less ${item.name}`} disabled={locked} onClick={() => setQuantity(item.dish_id, item.quantity - 1)}>
                    −
                  </Step>
                  <span className="min-w-8 text-center font-semibold tabular-nums">{item.quantity}</span>
                  <Step label={`One more ${item.name}`} disabled={locked} onClick={() => setQuantity(item.dish_id, item.quantity + 1)}>
                    +
                  </Step>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => setQuantity(item.dish_id, 0)}
                    className="ml-auto min-h-10 px-2 text-sm text-muted underline underline-offset-4 hover:text-chilli"
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-4 flex justify-between text-xl font-bold">
            <span>Total</span>
            <span className="tabular-nums">{rupees(cart.total)}</span>
          </p>
          <p className="mt-1 text-sm text-muted">
            {cart.eta_minutes !== null && `Arrives in about ${cart.eta_minutes} minutes. `}
            {cart.budget !== null && `Your budget is ${rupees(cart.budget)}.`}
          </p>
          {cart.warnings.map((warning) => (
            <p key={warning} className="mt-2 rounded-lg bg-marigold-soft px-3 py-2 text-sm">
              {warning}
            </p>
          ))}
          {onCheckout && (
            <button type="button" className="btn-primary mt-4 w-full" disabled={locked} onClick={onCheckout}>
              Review order
            </button>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-chilli">
          {error}
        </p>
      )}
    </section>
  );
}

function Step({ label, ...props }: { label: string } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      className="grid size-10 place-items-center rounded-lg border border-line text-lg hover:border-leaf disabled:opacity-50"
      {...props}
    />
  );
}
