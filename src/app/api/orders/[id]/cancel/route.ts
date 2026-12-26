import { userRoute } from "@/lib/api";
import { cancelOrder } from "@/lib/commerce/orders";

export const POST = userRoute<{ id: string }>(async (user, _request, { id }) => cancelOrder(user.id, id));
