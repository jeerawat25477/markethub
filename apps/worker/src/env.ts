import { InternalEnv, MailEnv, parseEnv, PaymentEnv, RedisEnv, RuntimeEnv, StorageEnv, T } from "@repo/config";

export const env = parseEnv(
  T.Composite([
    RuntimeEnv,
    RedisEnv,
    MailEnv,
    PaymentEnv,
    InternalEnv,
    StorageEnv,
    T.Object({
      WORKER_HEALTH_PORT: T.Number({ default: 4001 }),
      OUTBOX_POLL_MS: T.Number({ default: 1000 }),
      /** Where the mock gateway delivers its webhooks (the API). */
      API_INTERNAL_URL: T.String({ default: "http://localhost:4000", pattern: "^https?://" }),
    }),
  ]),
);
