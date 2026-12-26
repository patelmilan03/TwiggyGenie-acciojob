import { sql } from "drizzle-orm";
import { route } from "@/lib/api";
import { db } from "@/lib/db";

/** Wakes Neon, which sleeps after five idle minutes. The site calls this when someone opens it. */
export const POST = route(async () => {
  await db().execute(sql`select 1`);
  return { ok: true };
});
