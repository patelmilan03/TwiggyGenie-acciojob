import { CITY_CENTRES } from "./commerce/geo";
import { searchRestaurants } from "./commerce/search";
import type { Dish, SearchInput } from "./contracts";
import type { City } from "./domain";
import type { User } from "./users";

/** Time and weather suggestions. Set SUGGESTIONS=off to turn them off. */
const enabled = () => process.env.SUGGESTIONS !== "off";

type Weather = { celsius: number; raining: boolean };
export type Moment = { meal: Meal; weather: Weather | null };
type Meal = "breakfast" | "lunch" | "snack" | "dinner" | "late-night";

export type Suggestion = { line: string; dishes: (Dish & { restaurant_name: string })[] };

const hourInIndia = (now: Date) =>
  Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(now));

export function mealAt(now: Date): Meal {
  const hour = hourInIndia(now);
  if (hour >= 5 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 16) return "lunch";
  if (hour >= 16 && hour < 19) return "snack";
  if (hour >= 19 && hour < 23) return "dinner";
  return "late-night";
}

/** Open-Meteo is free and needs no key. Without an answer, suggestions fall back to the time of day. */
async function weatherIn(city: City): Promise<Weather | null> {
  const { lat, lng } = CITY_CENTRES[city];
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lng.toFixed(2)}&current=temperature_2m,precipitation`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500), next: { revalidate: 1800 } });
    if (!response.ok) return null;
    const { current } = (await response.json()) as { current?: { temperature_2m?: number; precipitation?: number } };
    if (typeof current?.temperature_2m !== "number") return null;
    return { celsius: Math.round(current.temperature_2m), raining: (current.precipitation ?? 0) > 0 };
  } catch {
    return null;
  }
}

export async function momentIn(city: City, now = new Date()): Promise<Moment | null> {
  return enabled() ? { meal: mealAt(now), weather: await weatherIn(city) } : null;
}

const HOT = 32;
const COLD = 18;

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
