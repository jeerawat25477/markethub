import { Type as T, type Static, type TObject } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";

/** Env groups. Each app composes only the groups it needs (see parseEnv). */
export const DatabaseEnv = T.Object({
  DATABASE_URL: T.String({ pattern: "^postgres(ql)?://" }),
});

export const RedisEnv = T.Object({
  REDIS_URL: T.String({ default: "redis://localhost:6379", pattern: "^rediss?://" }),
});

export const StorageEnv = T.Object({
  /** S3 endpoint the server talks to (RustFS in dev, R2 in prod). */
  STORAGE_ENDPOINT: T.String({ pattern: "^https?://" }),
  /** Endpoint the browser can reach, used to sign upload URLs. Defaults to STORAGE_ENDPOINT. */
  STORAGE_PUBLIC_ENDPOINT: T.Optional(T.String({ pattern: "^https?://" })),
  /** Base URL for objects under public/ (dev: <endpoint>/<bucket>, prod: the R2 public domain). */
  STORAGE_PUBLIC_URL: T.String({ pattern: "^https?://" }),
  STORAGE_REGION: T.String({ default: "auto" }),
  STORAGE_BUCKET: T.String({ minLength: 3 }),
  STORAGE_ACCESS_KEY_ID: T.String({ minLength: 1 }),
  STORAGE_SECRET_ACCESS_KEY: T.String({ minLength: 1 }),
});

export const AuthEnv = T.Object({
  /** Public origin of the site; the API is served under it at /api (same-origin). */
  APP_URL: T.String({ default: "http://localhost:3000", pattern: "^https?://" }),
  BETTER_AUTH_SECRET: T.String({ minLength: 32 }),
  /**
   * Comma-separated CIDRs of proxies in front of the API (Next, Traefik). The client IP
   * for rate limiting is the right-most x-forwarded-for entry outside these ranges.
   */
  AUTH_TRUSTED_PROXIES: T.String({ default: "127.0.0.1/32,::1/128" }),
});

export const MailEnv = T.Object({
  SMTP_HOST: T.String({ default: "localhost" }),
  SMTP_PORT: T.Number({ default: 1025 }),
  MAIL_FROM: T.String({ default: "MarketHub <no-reply@markethub.test>" }),
});

/** Payments. Only the mock provider exists for now (ADR-002); it never moves real money. */
export const PaymentEnv = T.Object({
  PAYMENT_PROVIDER: T.Union([T.Literal("mock")], { default: "mock" }),
  /** Shared secret the mock gateway signs its webhooks with. */
  MOCK_PAYMENT_SECRET: T.String({ minLength: 32 }),
  /** Platform fee on a store's items after discounts, in basis points (500 = 5%, ADR-040). Fixed per order when placed. */
  COMMISSION_RATE_BPS: T.Integer({ minimum: 0, maximum: 5000, default: 500 }),
});

/** Shared secret for worker → API job calls (CSV imports run in the API, ADR-034). */
export const InternalEnv = T.Object({
  INTERNAL_JOB_SECRET: T.String({ minLength: 32 }),
});

/** Per-caller limits on write routes, counted in Redis (ADR-055). */
export const RateLimitEnv = T.Object({
  RATE_LIMIT_ENABLED: T.Boolean({ default: true }),
  /** Key prefix; integration runs use their own so counts never carry over between runs. */
  RATE_LIMIT_PREFIX: T.String({ default: "rl", minLength: 1 }),
});

export const RuntimeEnv = T.Object({
  NODE_ENV: T.Union([T.Literal("development"), T.Literal("test"), T.Literal("production")], {
    default: "development",
  }),
});

export class EnvError extends Error {}

/**
 * Validate env against a schema: applies defaults, converts strings to numbers,
 * and throws one error listing every invalid variable.
 */
export function parseEnv<S extends TObject>(
  schema: S,
  source: Record<string, string | undefined> = process.env,
): Static<S> {
  const keys = Object.keys(schema.properties);
  const picked: Record<string, unknown> = {};
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined && value !== "") picked[key] = value;
  }
  const withDefaults = Value.Default(schema, picked);
  const converted = Value.Convert(schema, withDefaults);
  if (Value.Check(schema, converted)) return converted as Static<S>;

  const problems = [...Value.Errors(schema, converted)].map(
    (e) => `  ${e.path.replace(/^\//, "") || "(root)"}: ${e.message}`,
  );
  throw new EnvError(`Invalid environment variables:\n${[...new Set(problems)].join("\n")}`);
}

// Compose groups with T.Composite([A, B]) so the parsed type stays precise.
export { T, type Static };
