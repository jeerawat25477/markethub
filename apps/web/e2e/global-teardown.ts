import { resolve } from "node:path";
import postgres from "postgres";

/** Removes the accounts E2E created (…@example.test); their sessions and addresses cascade. */
export default async function globalTeardown() {
  if (!process.env.DATABASE_URL) {
    try {
      // Playwright runs from apps/web (bun run e2e)
      process.loadEnvFile(resolve(process.cwd(), "../../.env"));
    } catch {
      return; // no local env: nothing to clean
    }
  }
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    const removed = await sql`delete from "user" where email like 'e2e-%@example.test'`;
    console.log(`[e2e] removed ${removed.count} test users`);
  } finally {
    await sql.end();
  }
}
