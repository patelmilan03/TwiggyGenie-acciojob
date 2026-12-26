import { userRoute } from "@/lib/api";
import { getOrder } from "@/lib/commerce/orders";

export const GET = userRoute<{ id: string }>(async (user, _request, { id }) => getOrder(user.id, id));
