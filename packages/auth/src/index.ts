import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { AuthEnv, Static } from "@repo/config";
import type { db as Db, schema as Schema } from "@repo/db";

export type CreateAuthOptions = {
  db: typeof Db;
  schema: typeof Schema;
  env: Static<typeof AuthEnv>;
};

/**
 * Better Auth runs inside apps/api at /api/auth/*. The site and the API share one
 * origin (Next rewrites /api/* to Elysia), so APP_URL is the auth base URL too.
 */
export function createAuth({ db, schema, env }: CreateAuthOptions) {
  return betterAuth({
    baseURL: env.APP_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.APP_URL],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: true },
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type Session = Auth["$Infer"]["Session"];

export const ROLES = ["customer", "seller", "admin"] as const;
export type Role = (typeof ROLES)[number];

/** True when the user holds any of the roles. Users without a role are customers. */
export function hasRole(user: { role?: string | null } | null | undefined, ...roles: Role[]): boolean {
  if (!user) return false;
  return roles.includes((user.role ?? "customer") as Role);
}
