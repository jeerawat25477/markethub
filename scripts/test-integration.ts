/**
 * `bun run test:integration`: API tests against a throwaway database.
 * Derives <db>_test from DATABASE_URL, recreates it, migrates, seeds, then runs
 * the *.integration.test.ts files with DATABASE_URL pointing at it. The dev
 * database is never touched.
 */
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const devUrl = new URL(process.env.DATABASE_URL ?? "");
const devName = devUrl.pathname.slice(1);
if (!devName) throw new Error("DATABASE_URL is not set");
const testName = `${devName}_test`;
const testUrl = new URL(devUrl);
testUrl.pathname = `/${testName}`;

const admin = postgres(devUrl.toString(), { max: 1, onnotice: () => {} });
await admin.unsafe(`drop database if exists "${testName}" with (force)`);
await admin.unsafe(`create database "${testName}"`);
await admin.end();

const conn = postgres(testUrl.toString(), { max: 1, onnotice: () => {} });
await migrate(drizzle(conn), { migrationsFolder: "packages/db/drizzle" });
await conn.end();
console.log(`migrated ${testName}`);

// Own rate-limit keys per run: the counters live in the shared dev Redis
const env = { ...process.env, DATABASE_URL: testUrl.toString(), INTEGRATION_DB: "1", RATE_LIMIT_PREFIX: `rl-it-${Date.now()}` };
const run = (cmd: string[]) => Bun.spawnSync(cmd, { env, stdout: "inherit", stderr: "inherit" }).exitCode;

if (run(["bun", "packages/db/src/seed/index.ts"]) !== 0) process.exit(1);
process.exit(run(["bun", "test", "--timeout", "20000", ...(process.argv.length > 2 ? process.argv.slice(2) : ["integration"])]));
