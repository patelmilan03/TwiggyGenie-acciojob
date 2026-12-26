import { readBody, route } from "@/lib/api";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { startSession } from "@/lib/session";
import { publicProfile, signUp, signupSchema } from "@/lib/users";

export const POST = route(async (request) => {
  await rateLimit(`signup:${clientIp(request)}`, 10, 60);
  const user = await signUp(await readBody(request, signupSchema));
  await startSession(user.id);
  return Response.json(publicProfile(user), { status: 201 });
});
