"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CartBarText } from "@/components/cart-bar";
import { CartTicket } from "@/components/cart-ticket";
import { DishMenu } from "@/components/dish-menu";
import { DishRow } from "@/components/dish-row";
import { HostCard } from "@/components/group/host-panel";
import type { GroupStart } from "@/lib/commerce/group";
import type { Cart, Menu } from "@/lib/contracts";
import type { Diet } from "@/lib/domain";
import { countDishes } from "@/lib/menu-order";

type Props = { menu: Menu; diet: Diet; initialCart: Cart; sameCity: boolean; groupStart: GroupStart | null };

export function MenuView({ menu, diet, initialCart, sameCity, groupStart }: Props) {
  const router = useRouter();
  const [cart, setCart] = useState(initialCart);
  const [onlySuitable, setOnlySuitable] = useState(true);
  const { restaurant } = menu;
  const dishes = onlySuitable ? menu.dishes.filter((dish) => dish.suitable) : menu.dishes;
  const hidden = countDishes(menu.dishes.filter((dish) => !dish.suitable));
  const closedReason = !restaurant.is_open ? "Closed right now" : !sameCity ? `Delivers in ${restaurant.city} only` : null;

  return (
    <div className="page grid gap-10 max-lg:pb-0 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div>
        <h1 className="page-title">{restaurant.name}</h1>
        <p className="mt-1 text-muted">
          {restaurant.cuisine} in {restaurant.city}, rated {restaurant.rating.toFixed(1)}, open {restaurant.open_hours}
        </p>
        {closedReason && (
          <p className="mt-4 rounded-xl bg-chilli-soft px-4 py-3 font-medium text-chilli">{closedReason}, so it can&apos;t take orders.</p>
        )}
        <label className="mt-5 flex min-h-11 w-fit items-center gap-2 font-medium">
          <input type="checkbox" className="size-4 accent-brand" checked={onlySuitable} onChange={(e) => setOnlySuitable(e.target.checked)} />
          Only dishes that fit my profile
        </label>
        {onlySuitable && hidden > 0 && (
          <p className="text-sm text-muted">
            {hidden} {hidden === 1 ? "dish is" : "dishes are"} hidden because of your diet or allergies.
          </p>
        )}
        {dishes.length === 0 && <p className="mt-6">Nothing on this menu fits your profile. Ask Genie for a safe alternative.</p>}
        <DishMenu dishes={dishes} diet={diet} startWith={({ dish_id }) => cart.items.some((item) => item.dish_id === dish_id)}>
          {({ dish, choice }) => <DishRow dish={dish} choice={choice} blockedReason={dish.reason ?? closedReason} onCart={setCart} />}
        </DishMenu>
      </div>
      <div className="space-y-4 lg:sticky lg:top-8 lg:self-start">
        <div className="max-lg:hidden">
          <CartTicket cart={cart} onChange={setCart} onCheckout={() => router.push("/checkout")} />
        </div>
        {groupStart && !closedReason && <HostCard start={groupStart} restaurant={{ id: restaurant.restaurant_id, name: restaurant.name }} onCart={setCart} />}
      </div>
      {cart.items.length > 0 ? (
        <div className="sticky bottom-0 -mx-4 bg-paper px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
          <Link href="/checkout" className="cart-bar">
            <CartBarText cart={cart} />
          </Link>
        </div>
      ) : (
        <div className="lg:hidden" />
      )}
    </div>
  );
}
