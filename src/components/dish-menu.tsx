"use client";

import { useState } from "react";
import type { Dish } from "@/lib/contracts";
import type { Diet } from "@/lib/domain";
import { arrangeMenu, choicesFor, type DishGroup, MENU_SORTS, type MenuSort, sizeOf, withSize, withSpice } from "@/lib/menu-order";

type Row<T extends Dish> = {
  /** The version now chosen, under the name that all versions share. */
  dish: T;
  group: DishGroup<T>;
  /** Lets the customer pick a spice level and a size. Null when there is only one version. */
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
  const { spices, sizes } = choicesFor(versions);
  const oneSize = sizes.length === 1;
  const choice = versions.length > 1 && (
    <div className="mt-2 flex flex-wrap gap-2 pl-6">
      {spices.length > 1 && (
        <select
          aria-label={`Spice level of ${name}`}
          className="field-select w-auto text-base max-sm:pr-7"
          value={chosen.spice_level}
          onChange={(event) => setId(withSpice(versions, chosen, Number(event.target.value)).dish_id)}
        >
          {spices.map((spice) => (
            <option key={spice} value={spice}>
              Spice {spice}
            </option>
          ))}
        </select>
      )}
      {!oneSize && (
        <select
          aria-label={`Size of ${name}`}
          className="field-select w-32 text-base max-sm:w-27 max-sm:pr-7"
          value={sizeOf(chosen.name)}
          onChange={(event) => setId(withSize(versions, chosen, event.target.value).dish_id)}
        >
          {sizes.map(({ size, spices: madeAt }) => {
            const available = madeAt.includes(chosen.spice_level);
            return (
              <option key={size} value={size} disabled={!available}>
                {available ? size : `${size} (only at spice ${madeAt.join(", ")})`}
              </option>
            );
          })}
        </select>
      )}
    </div>
  );
  // With one size there is nothing to pick, so the name keeps saying which size it is.
  return children({ dish: oneSize ? chosen : { ...chosen, name }, group, choice: choice || null });
}
