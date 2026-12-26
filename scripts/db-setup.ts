import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { schema } from "../src/lib/db";
import { seed } from "../src/lib/db/seed";

/** Applies migrations and loads the dataset. Runs before every Vercel build and is safe to repeat. */
async function main() {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // No local file: use the environment, as on Vercel.
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.warn("DATABASE_URL is not set, so the database was not set up. Pages will build, but the app needs it to run.");
    return;
  }
  const pool = new Pool({ connectionString });
  try {
    const db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder: "drizzle" });
    console.log("Database ready:", await seed(db));
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
