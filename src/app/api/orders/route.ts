import { readBody, userRoute } from "@/lib/api";
import { listOrders, placeOrder } from "@/lib/commerce/orders";
import { toolContracts } from "@/lib/contracts";

export const GET = userRoute(async (user) => ({ orders: await listOrders(user.id) }));

export const POST = userRoute(async (user, request) => {
  const { confirmation_id } = await readBody(request, toolContracts.place_order.input);
  return Response.json(await placeOrder(user.id, confirmation_id), { status: 201 });
});
