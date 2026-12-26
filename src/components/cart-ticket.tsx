"use client";

import { useState } from "react";
import { api, messageOf } from "@/components/api";
import { rupees } from "@/components/format";
import { Tiffin } from "@/components/tiffin";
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
  const filled = cart && cart.items.length > 0;
  return (
    <section aria-label="Your cart">
      <Tiffin
        title={filled ? (cart.restaurant?.name ?? "Your cart") : "Your cart"}
        note={filled && cart.eta_minutes !== null && `About ${cart.eta_minutes} minutes away`}
        base={
          filled && (
            <>
              <p className="flex items-baseline justify-between font-semibold">
                <span>Total</span>
                <span className="font-display text-3xl leading-none font-bold tabular-nums">{rupees(cart.total)}</span>
              </p>
              {/* Above the budget, the server's own warning below says so. */}
              {cart.budget !== null && cart.total <= cart.budget && (
                <p className="mt-1 text-sm">
                  {rupees(cart.budget - cart.total)} left in your {rupees(cart.budget)} budget
                </p>
              )}
            </>
          )
        }
      >
        {!filled ? (
          <p className="tiffin-tier mt-1 rounded-b-3xl py-6 text-center text-muted">Empty for now. Tell Genie what you&apos;re craving, or pick a dish from a menu.</p>
        ) : (
          <ul>
            {cart.items.map((item) => (
              <li key={item.dish_id} className="tiffin-tier mt-1">
                <div className="flex justify-between gap-3 text-lg leading-snug font-semibold">
                  <span>{item.name}</span>
                  <span className="tabular-nums">{rupees(item.line_total)}</span>
                </div>
                <div className="mt-1.5 flex items-center gap-1">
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
                    className="ml-auto min-h-10 px-2 text-sm text-ink underline underline-offset-4 hover:no-underline"
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Tiffin>
      {filled && cart.conditions_changed && <p className="mt-3 rounded-xl bg-sun-soft px-4 py-2 text-sm">{cart.conditions_changed}</p>}
      {filled &&
        cart.warnings.map((warning) => (
          <p key={warning} className="mt-3 rounded-xl bg-sun-soft px-4 py-2 text-sm">
            {warning}
          </p>
        ))}
      {filled && onCheckout && (
        <button type="button" className="btn-brand mt-3 w-full" disabled={locked} onClick={onCheckout}>
          Review order
        </button>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-chilli-soft px-4 py-2 text-sm text-chilli">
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
      className="grid size-10 place-items-center rounded-lg border border-rim bg-card text-lg hover:border-brand disabled:opacity-50"
      {...props}
    />
  );
}
