import { readBody, route } from "@/lib/api";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { startSession } from "@/lib/session";
import { logIn, loginSchema, publicProfile } from "@/lib/users";

export const POST = route(async (request) => {
  await rateLimit(`login:${clientIp(request)}`, 10, 60);
  const user = await logIn(await readBody(request, loginSchema));
  await startSession(user.id);
  return publicProfile(user);
});
