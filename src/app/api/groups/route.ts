import { z } from "zod";
import { readBody, userRoute } from "@/lib/api";
import { startGroup } from "@/lib/commerce/group";
import { toolContracts } from "@/lib/contracts";

/** Starts a group order at one restaurant, or returns the host's open one. */
export const POST = userRoute(async (user, request) => {
  const { restaurant_id } = await readBody(request, z.object(toolContracts.get_menu.input.shape));
  return startGroup(user, restaurant_id);
});
