import { userRoute } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { issueToken } from "@/lib/session";

/** Creates a token for an outside assistant. It is shown once, because only its hash is stored. */
export const POST = userRoute(async (user) => {
  await rateLimit(`mcp-token:${user.id}`, 10, 60);
  const { token, expiresAt } = await issueToken(user.id, "mcp");
  return Response.json({ token, expires_at: expiresAt.toISOString() }, { status: 201 });
});
