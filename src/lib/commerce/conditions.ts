import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import type { CartConditions } from "../db/schema";
import { COLD, HOT, type Meal, type Moment, momentIn, type Weather } from "../moment";
import type { User } from "../users";

const HOUR_MS = 60 * 60_000;
/** Stops a cart that is still being filled from getting a notice when the clock passes 4 PM or a shower starts. */
const SETTLED_MS = HOUR_MS;
/** By then even the same meal time belongs to another day. */
const ANOTHER_DAY_MS = 12 * HOUR_MS;
/** So that 31 to 32 degrees doesn't count as a change to hot weather. */
const NOTABLE_DEGREES = 3;

const MEAL_TIMES: Record<Meal, string> = {
  breakfast: "breakfast time",
  lunch: "lunchtime",
  snack: "evening snack time",
  dinner: "dinner time",
  "late-night": "late night",
};

const feel = ({ celsius }: Weather) => (celsius >= HOT ? "hot" : celsius <= COLD ? "cold" : "mild");

/** Weather counts when it would change what we suggest: rain, heat or cold that came or went. */
function weatherChanged(before: Weather | null, now: Weather | null): boolean {
  if (!before || !now) return false;
  if (before.raining !== now.raining) return true;
  return feel(before) !== feel(now) && Math.abs(before.celsius - now.celsius) >= NOTABLE_DEGREES;
}

const sky = ({ celsius, raining }: Weather) => `${celsius}°C and ${raining ? "raining" : "dry"}`;

function dayOf(at: Date, now: Date): string {
  const date = (value: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long" }).format(value);
  if (date(at) === date(now)) return "today";
  if (date(at) === date(new Date(now.getTime() - 24 * HOUR_MS))) return "yesterday";
  return `on ${date(at)}`;
}

/** One or two sentences about what is different since the cart was last changed, or null when nothing notable is. */
export function describeChange(before: CartConditions, moment: Moment, now = new Date()): string | null {
  const at = new Date(before.at);
  const age = now.getTime() - at.getTime();
  if (age < SETTLED_MS) return null;
  const newTime = before.meal !== moment.meal || age >= ANOTHER_DAY_MS;
  const newWeather = weatherChanged(before.weather, moment.weather);
  if (!newTime && !newWeather) return null;

  const was = `${MEAL_TIMES[before.meal]} ${dayOf(at, now)}`;
  const is = `${MEAL_TIMES[moment.meal]}${before.meal === moment.meal && newTime ? " on another day" : ""}`;
  const [wasSky, isSky] = newWeather ? [`, when it was ${sky(before.weather!)}`, `, ${sky(moment.weather!)}`] : ["", ""];
  return `This cart is from ${was}${wasSky}. It's now ${is}${isSky}, so its dishes may not suit the moment.`;
}

/** The notice for the user's cart as it stands. Asks for the weather only when the cart is old enough to need it. */
export async function cartNotice(user: User): Promise<string | null> {
  const [cart] = await db().select({ conditions: schema.carts.conditions }).from(schema.carts).where(eq(schema.carts.userId, user.id));
  const before = cart?.conditions;
  if (!before || Date.now() - new Date(before.at).getTime() < SETTLED_MS) return null;
  const moment = await momentIn(user.city);
  return moment && describeChange(before, moment);
}
