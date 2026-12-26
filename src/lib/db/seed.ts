import { readFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "drizzle-orm";
import type { Allergen, City, VegType } from "../domain";
import { DEMO_LOGIN } from "../demo";
import { hashPassword } from "../passwords";
import type { Db } from ".";
import { dishes, restaurants, users } from "./schema";

type RawRestaurant = {
  id: string; name: string; city: City; cuisine: string; description: string; lat: number; lng: number;
  rating: number; open_hours: string; is_open: boolean; price_band: number;
};
type RawDish = {
  id: string; restaurant_id: string; name: string; veg_type: VegType; jain_friendly: boolean; spice_level: number;
  allergens: Allergen[]; price: number; prep_minutes: number; rating: number;
};

const load = async <T>(file: string): Promise<T[]> =>
  JSON.parse(await readFile(path.join(process.cwd(), "twiggy_genie_v1", file), "utf8"));

/** Loads the dataset and the demo account. Safe to run again: existing rows are left alone. */
export async function seed(db: Db) {
  const restaurantRows = (await load<RawRestaurant>("restaurants.json")).map((r) => ({
    id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, description: r.description, lat: r.lat, lng: r.lng,
    rating: r.rating, openHours: r.open_hours, isOpen: r.is_open, priceBand: r.price_band,
  }));
  const dishRows = (await load<RawDish>("dishes.json")).map((d) => ({
    id: d.id, restaurantId: d.restaurant_id, name: d.name, vegType: d.veg_type, jainFriendly: d.jain_friendly,
    spiceLevel: d.spice_level, allergens: d.allergens, price: d.price, prepMinutes: d.prep_minutes, rating: d.rating,
  }));

  await db.insert(restaurants).values(restaurantRows).onConflictDoNothing();
  for (let i = 0; i < dishRows.length; i += 500) {
    await db.insert(dishes).values(dishRows.slice(i, i + 500)).onConflictDoNothing();
  }

  const { password, allergens, ...profile } = DEMO_LOGIN;
  await db
    .insert(users)
    .values({ id: "usr_demo", ...profile, allergens: [...allergens], passwordHash: await hashPassword(password) })
    .onConflictDoNothing();

  const counts = await db.execute(
    sql`select (select count(*) from restaurants)::int as restaurants, (select count(*) from dishes)::int as dishes`,
  );
  return (counts as unknown as { rows: { restaurants: number; dishes: number }[] }).rows[0];
}
