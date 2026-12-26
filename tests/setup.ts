import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { type Db, schema, setDb } from "@/lib/db";
import { seed } from "@/lib/db/seed";
import { createEvalUser, evalProfileSchema, type User } from "@/lib/users";

/** An in-memory Postgres with the real migrations and dataset, so tests need no setup. */
export async function useTestDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  setDb(db);
  await seed(db);
  return db;
}

export const makeUser = (profile: Record<string, unknown> = {}): Promise<User> =>
  createEvalUser(evalProfileSchema.parse({ diet: "nonveg", city: "Bengaluru", ...profile }));
