"use client";

import { useState } from "react";
import { api, messageOf } from "@/components/api";
import { readTab, writeTab } from "@/components/chat/storage";
import { DishMenu } from "@/components/dish-menu";
import { DishFacts } from "@/components/dish-facts";
import { AllergenChoices, DietChoices } from "@/components/profile-fields";
import { Stepper } from "@/components/stepper";
import type { GroupView } from "@/lib/commerce/group";
import { unsuitableReason } from "@/lib/commerce/safety";
import type { Menu } from "@/lib/contracts";
import type { Allergen, Diet } from "@/lib/domain";
import { countDishes, sizeOf } from "@/lib/menu-order";
import { GroupList } from "./group-list";

type Guest = { id: string; name: string; diet: Diet; allergens: Allergen[] };

/** What a friend sees after opening a group link. No account needed. */
export default function GuestMenu({ initial, menu }: { initial: GroupView; menu: Menu }) {
  const storageKey = `genie-group-${initial.code}`;
  const [guest, setGuest] = useState(() => readTab<Guest>(storageKey));
  const [mine, setMine] = useState(() => readTab<Record<string, number>>(`${storageKey}-dishes`) ?? {});
  const [group, setGroup] = useState(initial);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  function join(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next: Guest = {
      id: crypto.randomUUID(),
      name: String(form.get("name")).trim(),
      diet: form.get("diet") as Diet,
      allergens: form.getAll("allergens") as Allergen[],
    };
    writeTab(storageKey, next);
    setGuest(next);
  }

  async function choose(dishId: string, quantity: number) {
    setBusy(true);
    setError(undefined);
    try {
      setGroup(await api<GroupView>(`/api/groups/${initial.code}/items`, "POST", { guest, dish_id: dishId, quantity }));
      const next = { ...mine, [dishId]: quantity };
      writeTab(`${storageKey}-dishes`, next);
      setMine(next);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  const title = (
    <>
      <h1 className="page-title">
        {group.host_name} is ordering from {menu.restaurant.name}
      </h1>
      <p className="mt-2 text-muted">Add what you want. {group.host_name} checks everything and places one order for the group.</p>
    </>
  );

  if (!guest) {
    return (
      <>
        {title}
        <form onSubmit={join} className="mt-6 space-y-5">
          <label className="block">
            <span className="mb-1 block font-medium">Your name</span>
            <input name="name" className="field" maxLength={40} autoComplete="given-name" required />
          </label>
          <DietChoices />
          <AllergenChoices hint="We hide dishes that contain these." />
          <button type="submit" className="btn-brand">
            See the menu
          </button>
        </form>
      </>
    );
  }

  const dishes = menu.dishes.filter(
    (dish) => !unsuitableReason(guest, { name: dish.name, vegType: dish.veg_type, jainFriendly: dish.jain_friendly, allergens: dish.allergens as Allergen[] }),
  );
  return (
    <>
      {title}
      <p className="mt-4 rounded-xl bg-brand-soft px-4 py-3">
        Hi {guest.name}. {countDishes(dishes)} of the {countDishes(menu.dishes)} dishes here fit you.
      </p>
      <GroupList group={group} />
      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-chilli-soft px-4 py-3 text-chilli">
          {error}
        </p>
      )}
      <DishMenu dishes={dishes} diet={guest.diet} startWith={({ dish_id }) => Boolean(mine[dish_id])}>
        {({ dish, group: { versions }, choice }) => {
          const quantity = mine[dish.dish_id] ?? 0;
          const others = versions.filter((version) => version.dish_id !== dish.dish_id && mine[version.dish_id]);
          return (
            <li className="flex items-start justify-between gap-4 py-4">
              <div className="min-w-0">
                <DishFacts dish={dish} />
                {choice}
                {others.length > 0 && (
                  <p className="mt-1 pl-6 text-sm text-ok">
                    You also have {others.map((other) => `${mine[other.dish_id]} × ${sizeOf(other.name)}, spice ${other.spice_level}`).join(" and ")}.
                  </p>
                )}
              </div>
              {quantity === 0 ? (
                <button type="button" className="btn-quiet shrink-0 max-sm:px-4" disabled={busy} aria-label={`Add ${dish.name}`} onClick={() => void choose(dish.dish_id, 1)}>
                  Add
                </button>
              ) : (
                <Stepper name={dish.name} quantity={quantity} disabled={busy} onChange={(next) => void choose(dish.dish_id, next)} />
              )}
            </li>
          );
        }}
      </DishMenu>
    </>
  );
}
