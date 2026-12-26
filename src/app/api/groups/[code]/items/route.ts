import { readBody, route } from "@/lib/api";
import { guestItemSchema, setGuestItem } from "@/lib/commerce/group";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const POST = route<{ code: string }>(async (request, { code }) => {
  await rateLimit(`group:${clientIp(request)}`, 60, 60);
  return setGuestItem(code, await readBody(request, guestItemSchema));
});
