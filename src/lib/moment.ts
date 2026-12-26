import { CITY_CENTRES } from "./commerce/geo";
import type { City } from "./domain";

/** Suggestions and cart notices that depend on the time and weather. Set SUGGESTIONS=off to turn them off. */
const enabled = () => process.env.SUGGESTIONS !== "off";

export type Weather = { celsius: number; raining: boolean };
export type Moment = { meal: Meal; weather: Weather | null };
export type Meal = "breakfast" | "lunch" | "snack" | "dinner" | "late-night";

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

/** At or beyond these temperatures, the weather matters more than the time of day. */
export const HOT = 32;
export const COLD = 18;
