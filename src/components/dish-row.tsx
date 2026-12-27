"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, api, messageOf } from "@/components/api";
import { DishFacts } from "@/components/dish-facts";
import { rupees } from "@/components/format";
import type { Cart, Dish } from "@/lib/contracts";

type Props = { dish: Dish; choice?: React.ReactNode; blockedReason?: string | null; onCart?: (cart: Cart) => void };

export function DishRow({ dish, choice, blockedReason, onCart }: Props) {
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
        <DishFacts dish={dish} dimmed={Boolean(blockedReason)} />
        {choice}
        {blockedReason && <p className="mt-1 pl-6 text-sm text-chilli">{blockedReason}</p>}
        {note && (
          <p role="status" className={`mt-1 pl-6 text-sm ${note.ok ? "text-ok" : "text-chilli"}`}>
            {note.text}
            {/* A menu shows the cart beside the dishes. Search results don't, so they need a way on. */}
            {note.ok && !onCart && (
              <>
                {" "}
                <Link href="/checkout" className="font-semibold underline">
                  Review order
                </Link>
              </>
            )}
          </p>
        )}
        {conflict && (
          <button type="button" className="btn-quiet mt-2 ml-6" onClick={() => void add(true)} disabled={busy}>
            Empty the cart and add this
          </button>
        )}
      </div>
      {!blockedReason && (
        <button type="button" className="btn-quiet shrink-0 max-sm:px-4" onClick={() => void add(false)} disabled={busy} aria-label={`Add ${dish.name}`}>
          Add
        </button>
      )}
    </li>
  );
}
