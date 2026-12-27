import { eq, sql } from "drizzle-orm";
import { db, schema } from "./db";
import { CommerceError } from "./errors";

/**
 * Counts calls per key in a fixed window. It lives in the database because
 * serverless instances don't share memory.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const { rateLimits } = schema;
  const expired = sql`${rateLimits.windowStart} < now() - make_interval(secs => ${windowSeconds}::int)`;
  const [row] = await db()
    .insert(rateLimits)
    .values({ key, windowStart: sql`now()`, count: 1 })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
        windowStart: sql`case when ${expired} then now() else ${rateLimits.windowStart} end`,
      },
    })
    .returning({ count: rateLimits.count });
  if (row.count > limit) {
    throw new CommerceError("RATE_LIMITED", "Too many requests. Please wait a minute and try again.");
  }
}

/**
 * Lets one piece of work run at a time for a key. Returns a function that ends
 * the turn, or null while an earlier turn is running. A turn that never ends,
 * because the server stopped, runs out after maxSeconds.
 */
export async function takeTurn(key: string, maxSeconds: number): Promise<(() => Promise<void>) | null> {
  try {
    await rateLimit(key, 1, maxSeconds);
  } catch (error) {
    if (error instanceof CommerceError) return null;
    throw error;
  }
  return async () => void (await db().delete(schema.rateLimits).where(eq(schema.rateLimits.key, key)));
}

export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}
