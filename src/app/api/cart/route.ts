import { readBody, userRoute } from "@/lib/api";
import { changeCart, viewCart } from "@/lib/commerce/cart";
import { toolContracts } from "@/lib/contracts";

export const GET = userRoute(async (user) => viewCart(user));

export const POST = userRoute(async (user, request) =>
  changeCart(user, await readBody(request, toolContracts.add_to_cart.input)),
);
