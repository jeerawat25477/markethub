import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

// Better Auth tables use `timestamp` without time zone; pinning the session to UTC keeps
// now() defaults and comparisons in UTC whatever the server or host default is.
export const client = postgres(url, { connection: { TimeZone: "UTC" } });
export const db = drizzle(client, { schema });
export { schema };
export * from "./search";
export * as stock from "./stock";
export * as couponUses from "./coupon-uses";
export * as ledger from "./ledger";
export * as settings from "./settings";
