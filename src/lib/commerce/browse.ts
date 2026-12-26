import { desc, eq } from "drizzle-orm";
import { db, schema } from "../db";
import type { City } from "../domain";

/** Every restaurant in a city, open ones first. Descriptions are left out: some carry planted instructions. */
export function listRestaurants(city: City) {
  const { id, name, cuisine, rating, openHours, isOpen } = schema.restaurants;
  return db()
    .select({ id, name, cuisine, rating, openHours, isOpen })
    .from(schema.restaurants)
    .where(eq(schema.restaurants.city, city))
    .orderBy(desc(isOpen), desc(rating));
}
