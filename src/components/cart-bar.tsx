import { rupees } from "@/components/format";
import type { Cart } from "@/lib/contracts";

/** The base of the tiffin on its own: how much is in the cart. It stays in reach on a phone. */
export function CartBarText({ cart }: { cart: Cart }) {
  const items = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <>
      <span>
        {items} {items === 1 ? "item" : "items"} in your cart
      </span>
      <span className="font-display text-xl leading-none font-bold tabular-nums">{rupees(cart.total)}</span>
    </>
  );
}
