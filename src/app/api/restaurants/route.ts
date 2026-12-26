import { z } from "zod";
import { userRoute } from "@/lib/api";
import { searchRestaurants } from "@/lib/commerce/search";
import { toolContracts } from "@/lib/contracts";

const number = z.coerce.number();
/** The same filters as the MCP tool, read from the query string. */
const filters = z
  .object({
    query: z.string(),
    cuisine: z.string(),
    veg_only: z.stringbool(),
    max_price: number,
    min_rating: number,
    max_eta_minutes: number,
    min_spice: number,
    max_spice: number,
    exclude_allergens: z.string().transform((value) => value.split(",")),
  })
  .partial()
  .pipe(toolContracts.search_restaurants.input);

export const GET = userRoute(async (user, request) => {
  const given = [...new URL(request.url).searchParams].filter(([, value]) => value !== "");
  return searchRestaurants(user, filters.parse(Object.fromEntries(given)));
});
