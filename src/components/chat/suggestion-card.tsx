import { rupees } from "@/components/format";
import { VegMark } from "@/components/veg-mark";
import type { Suggestion } from "@/lib/suggestions";

/** Real dishes chosen for the time and weather. Picking one sends it to Genie as a normal request. */
export function SuggestionCard({ suggestion, onPick }: { suggestion: Suggestion; onPick: (text: string) => void }) {
  return (
    <section aria-label="Suggestions for right now" className="mt-8">
      <h2 className="text-xl font-bold">{suggestion.line}</h2>
      <ul className="mt-3 divide-y divide-line rounded-2xl bg-card px-5">
        {suggestion.dishes.map((dish) => (
          <li key={dish.dish_id}>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-4 py-3 text-left hover:text-brand"
              onClick={() => onPick(`I'd like one ${dish.name} from ${dish.restaurant_name}.`)}
            >
              <span className="flex min-w-0 items-start gap-2">
                <span className="mt-1">
                  <VegMark type={dish.veg_type} />
                </span>
                <span>
                  <span className="block font-semibold">{dish.name}</span>
                  <span className="block text-sm text-muted">
                    {dish.restaurant_name}, about {dish.eta_minutes} min
                  </span>
                </span>
              </span>
              <span className="font-semibold tabular-nums">{rupees(dish.price)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
