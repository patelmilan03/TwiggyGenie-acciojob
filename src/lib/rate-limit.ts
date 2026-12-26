import { sql } from "drizzle-orm";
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

export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}
