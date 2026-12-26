import { count, sql } from "drizzle-orm";
import { route } from "@/lib/api";
import { db, schema } from "@/lib/db";
import { CommerceError } from "@/lib/errors";

/**
 * Runs once a day (see vercel.json) to check that the site can reach its database.
 * Don't run it often: keeping Neon awake all day would use up the free compute hours.
 */
export const GET = route(async (request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    throw new CommerceError("UNAUTHENTICATED", "This job needs the cron secret.");
  }
  const [{ restaurants }] = await db().select({ restaurants: count() }).from(schema.restaurants);
  const run = { restaurants, lastRunAt: sql`now()` };
  await db()
    .insert(schema.jobRuns)
    .values({ name: "keep-alive", ...run })
    .onConflictDoUpdate({ target: schema.jobRuns.name, set: run });
  return { ok: restaurants > 0, restaurants };
});
