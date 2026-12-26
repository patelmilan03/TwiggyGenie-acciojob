import { searchRestaurants } from "./commerce/search";
import type { Dish, SearchInput } from "./contracts";
import type { City } from "./domain";
import { COLD, HOT, type Meal, type Moment } from "./moment";
import type { User } from "./users";

export type Suggestion = { line: string; dishes: (Dish & { restaurant_name: string })[] };

const BY_MEAL: Record<Meal, { line: string; search: SearchInput }> = {
  breakfast: { line: "Good morning. A proper breakfast?", search: { cuisine: "South Indian" } },
  lunch: { line: "It's lunchtime. Something that won't take long?", search: { max_eta_minutes: 35 } },
  snack: { line: "Evening snack time.", search: { cuisine: "Street Food" } },
  dinner: { line: "Dinner time. These are rated well near you.", search: { cuisine: "North Indian" } },
  "late-night": { line: "Up late? These are still open.", search: { max_spice: 3 } },
};

/** The weather decides when it is notable, and the time of day otherwise. */
export function themeFor({ meal, weather }: Moment, city: City): { line: string; search: SearchInput } {
  if (weather?.raining) return { line: `It's raining in ${city}. Something hot and spicy?`, search: { min_spice: 4 } };
  if (weather && weather.celsius >= HOT) return { line: `It's ${weather.celsius}°C in ${city}. Something mild and easy?`, search: { max_spice: 1 } };
  if (weather && weather.celsius <= COLD) return { line: `It's ${weather.celsius}°C in ${city}. Something to warm you up?`, search: { min_spice: 3 } };
  const { line, search } = BY_MEAL[meal];
  return { line: weather ? `${weather.celsius}°C in ${city}. ${line}` : line, search };
}

/** Up to three real dishes that suit the moment, the profile and the budget. */
export async function suggestFor(user: User, moment: Moment): Promise<Suggestion | null> {
  const { line, search } = themeFor(moment, user.city);
  const max_price = user.budget ?? undefined;
  let result = await searchRestaurants(user, { ...search, max_price });
  // Not every city has every cuisine, so fall back to the best-rated safe dishes.
  if (result.restaurants.length === 0) result = await searchRestaurants(user, { max_price });
  const dishes = result.restaurants.slice(0, 3).map(({ name, dishes: [best] }) => ({ ...best, restaurant_name: name }));
  return dishes.length > 0 ? { line, dishes } : null;
}
