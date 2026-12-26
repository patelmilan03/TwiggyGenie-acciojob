"use client";

import { useState } from "react";
import { api, messageOf } from "@/components/api";
import { readTab, writeTab } from "@/components/chat/storage";
import { label, rupees } from "@/components/format";
import { AllergenChoices, DietChoices } from "@/components/profile-fields";
import { VegMark } from "@/components/veg-mark";
import type { GroupView } from "@/lib/commerce/group";
import { unsuitableReason } from "@/lib/commerce/safety";
import type { Menu } from "@/lib/contracts";
import type { Allergen, Diet } from "@/lib/domain";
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
      <h1 className="text-3xl font-extrabold tracking-tight">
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
          <button type="submit" className="btn-primary">
            See the menu
          </button>
        </form>
      </>
    );
  }

  const dishes = menu.dishes.filter(
    (dish) => dish.suitable && !unsuitableReason(guest, { name: dish.name, vegType: dish.veg_type, jainFriendly: dish.jain_friendly, allergens: dish.allergens as Allergen[] }),
  );
  return (
    <>
      {title}
      <p className="mt-4 rounded-lg bg-leaf-soft px-4 py-3">
        Hi {guest.name}. These {dishes.length} of {menu.dishes.length} dishes fit both you and {group.host_name}.
      </p>
      <GroupList group={group} />
      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-chilli-soft px-4 py-3 text-chilli">
          {error}
        </p>
      )}
      <ul className="mt-4 divide-y divide-line">
        {dishes.map((dish) => {
          const quantity = mine[dish.dish_id] ?? 0;
          return (
            <li key={dish.dish_id} className="flex items-start justify-between gap-4 py-4">
              <div>
                <h2 className="flex items-start gap-2 text-lg font-semibold">
                  <span className="mt-1.5">
                    <VegMark type={dish.veg_type} />
                  </span>
                  {dish.name}
                </h2>
                <p className="text-sm text-muted">
                  {rupees(dish.price)}, spice {dish.spice_level} of 5
                  {dish.allergens.length > 0 && `, contains ${dish.allergens.map(label).join(", ")}`}
                </p>
              </div>
              {quantity === 0 ? (
                <button type="button" className="btn-quiet shrink-0" disabled={busy} aria-label={`Add ${dish.name}`} onClick={() => void choose(dish.dish_id, 1)}>
                  Add
                </button>
              ) : (
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" className="btn-quiet px-3" disabled={busy} aria-label={`One less ${dish.name}`} onClick={() => void choose(dish.dish_id, quantity - 1)}>
                    −
                  </button>
                  <span className="min-w-8 text-center font-semibold tabular-nums">{quantity}</span>
                  <button type="button" className="btn-quiet px-3" disabled={busy} aria-label={`One more ${dish.name}`} onClick={() => void choose(dish.dish_id, quantity + 1)}>
                    +
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
