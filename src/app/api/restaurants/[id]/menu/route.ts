import { userRoute } from "@/lib/api";
import { getMenu } from "@/lib/commerce/search";

export const GET = userRoute<{ id: string }>(async (user, _request, { id }) => getMenu(user, id.toUpperCase()));
