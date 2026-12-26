import { readBody, route } from "@/lib/api";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { issueToken } from "@/lib/session";
import { createEvalUser, evalProfileSchema } from "@/lib/users";

/**
 * Required by the brief: makes a fresh test user and returns an MCP token.
 * It is open to anyone, but it can only create new users, never reach existing ones.
 */
export const POST = route(async (request) => {
  await rateLimit(`eval-token:${clientIp(request)}`, 120, 60);
  const user = await createEvalUser(await readBody(request, evalProfileSchema));
  const { token } = await issueToken(user.id, "eval");
  return { token };
});
