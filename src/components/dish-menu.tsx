"use client";

import { useState } from "react";
import { rupees } from "@/components/format";
import type { Dish } from "@/lib/contracts";
import type { Diet } from "@/lib/domain";
import { arrangeMenu, type DishGroup, MENU_SORTS, type MenuSort, sizeOf } from "@/lib/menu-order";

type Row<T extends Dish> = {
  /** The version now chosen, under the name that all versions share. */
  dish: T;
  group: DishGroup<T>;
  /** Lets the customer pick another version. Null when there is only one. */
  choice: React.ReactNode;
};
type Props<T extends Dish> = {
  dishes: T[];
  diet: Diet;
  /** A version to start with, such as one already added. */
  startWith?: (dish: T) => boolean;
  children: (row: Row<T>) => React.ReactNode;
};

/** A restaurant's dishes with a sort control, and one row for all sizes and spice levels of a dish. */
export function DishMenu<T extends Dish>({ dishes, diet, startWith, children }: Props<T>) {
  const [sort, setSort] = useState<MenuSort>("food");
  if (dishes.length === 0) return null;
  return (
    <>
      <label className="mt-5 flex w-fit items-center gap-3 font-medium">
        Sort by
        <select className="field-select w-auto" value={sort} onChange={(event) => setSort(event.target.value as MenuSort)}>
          {Object.entries(MENU_SORTS).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </label>
      {arrangeMenu(dishes, sort, diet).map(({ title, groups }) => (
        <section key={title ?? sort} aria-label={title ?? "Dishes"}>
          {title && <h2 className="mt-6 text-xl font-bold">{title}</h2>}
          <ul className="mt-3 divide-y divide-line rounded-2xl bg-card px-5">
            {groups.map((group) => (
              <GroupRow key={`${sort}|${group.key}`} group={group} startWith={startWith}>
                {children}
              </GroupRow>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function GroupRow<T extends Dish>({ group, startWith, children }: { group: DishGroup<T> } & Pick<Props<T>, "startWith" | "children">) {
  const { versions, name } = group;
  const [id, setId] = useState(() => (startWith && versions.find(startWith)?.dish_id) ?? versions[0].dish_id);
  const chosen = versions.find((version) => version.dish_id === id) ?? versions[0];
  const inOrder = [...versions].sort((a, b) => a.spice_level - b.spice_level || a.price - b.price);
  const choice = versions.length > 1 && (
    <select aria-label={`Spice and size of ${name}`} className="field-select mt-2 ml-6 w-[calc(100%-1.5rem)] max-w-72 text-base" value={chosen.dish_id} onChange={(event) => setId(event.target.value)}>
      {inOrder.map((version) => (
        <option key={version.dish_id} value={version.dish_id}>
          Spice {version.spice_level}, {sizeOf(version.name)}, {rupees(version.price)}
        </option>
      ))}
    </select>
  );
  return children({ dish: versions.length > 1 ? { ...chosen, name } : chosen, group, choice: choice || null });
}
