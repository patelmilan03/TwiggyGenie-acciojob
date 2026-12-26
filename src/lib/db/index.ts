import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool, type PoolConfig } from "pg";
import * as schema from "./schema";

/** Works for both node-postgres (the app) and PGlite (the tests). */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * `pg` already checks certificates fully for sslmode=require, which Neon's
 * connection string uses, but logs a long warning about it. Naming the mode
 * keeps the same checks without the warning.
 */
export function createPool(url: string, options?: PoolConfig): Pool {
  const connectionString = url.replace(/([?&]sslmode=)(?:prefer|require)(?=&|$)/, "$1verify-full");
  return new Pool({ ...options, connectionString });
}

// Kept on globalThis so hot reloads in development reuse one pool.
const store = globalThis as unknown as { twiggyDb?: Db };

export function db(): Db {
  if (!store.twiggyDb) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set. See .env.example.");
    const pool = createPool(connectionString, {
      max: 5,
      idleTimeoutMillis: 5_000,
    });
    // Neon closes idle connections. Without a listener, that would crash the process.
    pool.on("error", (error) => console.error("Idle database connection failed:", error.message));
    store.twiggyDb = drizzle(pool, { schema });
  }
  return store.twiggyDb;
}

/** Lets tests swap in an in-memory database. */
export function setDb(database: Db) {
  store.twiggyDb = database;
}

export { schema };
