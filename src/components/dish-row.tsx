"use client";

import { useState } from "react";
import { ApiError, api, messageOf } from "@/components/api";
import { label, rupees } from "@/components/format";
import { VegMark } from "@/components/veg-mark";
import type { Cart, Dish } from "@/lib/contracts";

type Props = { dish: Dish; blockedReason?: string | null; onCart?: (cart: Cart) => void };

export function DishRow({ dish, blockedReason, onCart }: Props) {
  const [note, setNote] = useState<{ ok: boolean; text: string }>();
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);

  async function add(replaceCart: boolean) {
    setBusy(true);
    setConflict(false);
    try {
      const cart = await api<Cart>("/api/cart", "POST", { dish_id: dish.dish_id, quantity: 1, replace_cart: replaceCart });
      setNote({ ok: true, text: `Added. Your cart is ${rupees(cart.total)}.` });
      onCart?.(cart);
    } catch (error) {
      const otherRestaurant = error instanceof ApiError && error.code === "CART_RESTAURANT_CONFLICT" ? error.details.cart_restaurant : undefined;
      setConflict(otherRestaurant !== undefined);
      setNote({
        ok: false,
        text: otherRestaurant ? `Your cart has dishes from ${otherRestaurant}, and an order can hold only one restaurant.` : messageOf(error),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex items-start justify-between gap-4 py-4">
      <div className="min-w-0">
        <h3 className={`flex items-start gap-2 text-lg font-semibold ${blockedReason ? "text-muted" : ""}`}>
          <span className="mt-1.5">
            <VegMark type={dish.veg_type} />
          </span>
          {dish.name}
        </h3>
        <p className="mt-0.5 text-sm text-muted">
          {rupees(dish.price)}, rated {dish.rating}, spice {dish.spice_level} of 5, about {dish.eta_minutes} min
        </p>
        {dish.allergens.length > 0 && <p className="text-sm text-muted">Contains {dish.allergens.map(label).join(", ")}</p>}
        {blockedReason && <p className="mt-1 text-sm text-chilli">{blockedReason}</p>}
        {note && (
          <p role="status" className={`mt-1 text-sm ${note.ok ? "text-leaf" : "text-chilli"}`}>
            {note.text}
          </p>
        )}
        {conflict && (
          <button type="button" className="btn-quiet mt-2" onClick={() => void add(true)} disabled={busy}>
            Empty the cart and add this
          </button>
        )}
      </div>
      {!blockedReason && (
        <button type="button" className="btn-quiet shrink-0" onClick={() => void add(false)} disabled={busy} aria-label={`Add ${dish.name}`}>
          Add
        </button>
      )}
    </li>
  );
}
