import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware, getIP } from "better-auth/api";
import { admin } from "better-auth/plugins";
import type { AuthEnv, Static } from "@repo/config";
import { brand } from "@repo/config/brand";
import type { db as Db, schema as Schema } from "@repo/db";

export * from "./permissions";

export const LOCALES = ["th", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const toLocale = (value: unknown): Locale => (value === "en" ? "en" : "th");

/** Better Auth's lifetime for verification and password-reset links. */
export const LINK_TTL_SECONDS = 60 * 60;

export type AuthMail = {
  kind: "verify-email" | "reset-password";
  to: string;
  name: string;
  locale: Locale;
  url: string;
};

export type CreateAuthOptions = {
  db: typeof Db;
  schema: typeof Schema;
  env: Static<typeof AuthEnv>;
  /** Delivers auth emails; apps/api queues them through the outbox. */
  sendMail: (mail: AuthMail) => Promise<void>;
  /**
   * Runs after any sign-in creates a session (password sign-in, auto sign-in after
   * email verification). apps/api merges the guest cart here. Errors are logged and
   * never fail the sign-in.
   */
  onSessionCreated?: (event: SessionCreatedEvent) => Promise<void>;
};

export type SessionCreatedEvent = {
  userId: string;
  /** Cookie header of the sign-in request. */
  cookieHeader: string | null;
  /** Expires a cookie on the sign-in response. */
  clearCookie: (name: string) => void;
};

/**
 * Better Auth runs inside apps/api at /api/auth/*. The site and the API share one
 * origin (Next rewrites /api/* to Elysia), so APP_URL is the auth base URL too.
 */
export function createAuth({ db, schema, env, sendMail, onSessionCreated }: CreateAuthOptions) {
  const mail = (kind: AuthMail["kind"], user: { email: string; name: string; locale?: unknown }, url: string) =>
    sendMail({ kind, to: user.email, name: user.name, locale: toLocale(user.locale), url });

  return betterAuth({
    appName: brand.name,
    baseURL: env.APP_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.APP_URL],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: LINK_TTL_SECONDS,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) => mail("reset-password", user, url),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true, // signing in unverified re-sends the link (rate limited)
      autoSignInAfterVerification: true,
      expiresIn: LINK_TTL_SECONDS,
      sendVerificationEmail: ({ user, url }) => mail("verify-email", user, url),
    },
    user: {
      additionalFields: {
        locale: { type: "string", required: false, defaultValue: "th", input: true },
      },
    },
    databaseHooks: {
      user: {
        create: { before: async (user) => ({ data: { ...user, locale: toLocale(user.locale) } }) },
        update: {
          before: async (user) => ({ data: "locale" in user ? { ...user, locale: toLocale(user.locale) } : user }),
        },
      },
    },
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        const created = ctx.context.newSession;
        if (!created || !onSessionCreated) return;
        try {
          await onSessionCreated({
            userId: created.user.id,
            cookieHeader: ctx.headers?.get("cookie") ?? null,
            clearCookie: (name) => ctx.setCookie(name, "", { path: "/", maxAge: 0 }),
          });
        } catch (err) {
          console.error("[auth] onSessionCreated failed", err);
        }
      }),
    },
    plugins: [admin({ defaultRole: "customer", adminRoles: ["admin"] })],
    // Defaults per IP: sign-in/up 3 per 10 s, reset/verification mail 3 per minute.
    rateLimit: { enabled: true, storage: "database", window: 60, max: 100 },
    advanced: {
      cookiePrefix: "mh",
      ipAddress: { trustedProxies: trustedProxyList(env.AUTH_TRUSTED_PROXIES) },
    },
  });
}

/** Parses AUTH_TRUSTED_PROXIES (comma-separated CIDRs). */
export const trustedProxyList = (value: string) => value.split(",").map((s) => s.trim()).filter(Boolean);

/**
 * The client IP exactly as Better Auth's rate limiter sees it: the right-most
 * x-forwarded-for entry outside the trusted proxies (ADR-021). Null when unknown;
 * Better Auth's loopback fallback for dev/test counts as unknown, so local traffic
 * is never pooled into one bucket.
 */
export function clientIp(headers: Headers, trustedProxies: string[]): string | null {
  const ip = getIP(headers, { advanced: { ipAddress: { trustedProxies, ipv6Subnet: 64 } } });
  return ip && ip !== "127.0.0.1" && ip !== "::1" ? ip : null;
}

export type Auth = ReturnType<typeof createAuth>;
export type Session = Auth["$Infer"]["Session"];
