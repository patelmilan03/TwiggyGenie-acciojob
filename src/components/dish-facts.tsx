import { label, rupees } from "@/components/format";
import { Rating } from "@/components/icons";
import { VegMark } from "@/components/veg-mark";
import type { Dish } from "@/lib/contracts";

type Props = { dish: Dish; choice?: React.ReactNode; heading?: "h2" | "h3"; dimmed?: boolean };

/** What every dish list shows: the food mark and name, any spice and size choice, then the price for it and what helps to choose. */
export function DishFacts({ dish, choice, heading: Heading = "h3", dimmed = false }: Props) {
  return (
    <>
      <Heading className={`flex items-start gap-2 font-sans text-lg leading-snug font-semibold ${dimmed ? "text-muted" : ""}`}>
        <span className="mt-1">
          <VegMark type={dish.veg_type} />
        </span>
        {dish.name}
      </Heading>
      {choice}
      <p aria-live={choice ? "polite" : undefined} className={`${choice ? "mt-2" : "mt-1"} flex flex-wrap items-baseline gap-x-2.5 pl-6 sm:gap-x-3 text-sm whitespace-nowrap text-muted`}>
        <span className={`text-base font-semibold tabular-nums ${dimmed ? "" : "text-ink"}`}>{rupees(dish.price)}</span>
        <Rating value={dish.rating} />
        <span>{dish.eta_minutes} min</span>
        <span>Spice {dish.spice_level} of 5</span>
      </p>
      {dish.allergens.length > 0 && <p className="pl-6 text-sm text-muted">Contains {dish.allergens.map(label).join(", ")}</p>}
    </>
  );
}
