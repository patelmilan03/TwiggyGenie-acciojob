import { type City, TRAVEL_SPEED_KMH } from "../domain";

type Point = { lat: number; lng: number };

/**
 * Average restaurant location in each city. We don't geocode addresses, so
 * every delivery in a city is measured from this point.
 */
export const CITY_CENTRES: Record<City, Point> = {
  Bengaluru: { lat: 12.9680, lng: 77.5871 },
  Mumbai: { lat: 19.0590, lng: 72.8782 },
  Delhi: { lat: 28.6225, lng: 77.2146 },
  Hyderabad: { lat: 17.3892, lng: 78.4804 },
  Chennai: { lat: 13.0689, lng: 80.2747 },
  Pune: { lat: 18.5116, lng: 73.8745 },
};

export function distanceKm(a: Point, b: Point): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** ETA = prep time + travel time, rounded up to whole minutes. */
export function etaMinutes(prepMinutes: number, restaurant: Point, city: City): number {
  const hours = distanceKm(restaurant, CITY_CENTRES[city]) / TRAVEL_SPEED_KMH;
  return Math.ceil(prepMinutes + hours * 60);
}
