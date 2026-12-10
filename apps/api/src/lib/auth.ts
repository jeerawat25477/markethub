import { createAuth } from "@repo/auth";
import { db, schema } from "@repo/db";
import { env } from "../env";

// The Better Auth CLI reads this file (`auth` export) to generate packages/db/src/schema/auth.ts.
export const auth = createAuth({ db, schema, env });
