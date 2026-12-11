/**
 * Applies Drizzle migrations: `bun dist/ops/migrate.js` in the api image (the `migrate`
 * one-shot service in docker-compose.prod.yml runs it before the API starts, ADR-058).
 * Holds a Postgres advisory lock, so two deploys starting at once run them one after
 * the other; drizzle records what ran, so a second run does nothing.
 */
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/** Any constant; shared by every process that migrates this database. */
const LOCK_ID = 727_001;

export async function runMigrations(databaseUrl: string, migrationsFolder: string) {
  const sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  try {
    await sql`select pg_advisory_lock(${LOCK_ID})`;
    await migrate(drizzle(sql), { migrationsFolder });
    const [last] = await sql<{ hash: string; created_at: string }[]>`
      select hash, created_at::text from drizzle.__drizzle_migrations order by created_at desc limit 1`;
    return { last: last?.created_at ?? null };
  } finally {
    await sql`select pg_advisory_unlock(${LOCK_ID})`.catch(() => {});
    await sql.end({ timeout: 5 });
  }
}

if (import.meta.main) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const folder = process.env.MIGRATIONS_DIR ?? "drizzle";
  const started = performance.now();
  const { last } = await runMigrations(url, folder);
  console.log(`migrations up to date (latest ${last}) in ${Math.round(performance.now() - started)} ms`);
}
