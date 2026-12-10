import { MailEnv, parseEnv, RedisEnv, RuntimeEnv, T } from "@repo/config";

export const env = parseEnv(
  T.Composite([
    RuntimeEnv,
    RedisEnv,
    MailEnv,
    T.Object({
      WORKER_HEALTH_PORT: T.Number({ default: 4001 }),
      OUTBOX_POLL_MS: T.Number({ default: 1000 }),
    }),
  ]),
);
