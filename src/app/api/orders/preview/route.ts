import { readBody, userRoute } from "@/lib/api";
import { previewOrder } from "@/lib/commerce/orders";
import { toolContracts } from "@/lib/contracts";

export const POST = userRoute(async (user, request) => {
  const { max_total } = await readBody(request, toolContracts.preview_order.input);
  return previewOrder(user, max_total);
});
