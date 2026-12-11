import { AuthEnv, InternalEnv, parseEnv, PaymentEnv, RedisEnv, RuntimeEnv, StorageEnv, T } from "@repo/config";

export const env = parseEnv(
  T.Composite([RuntimeEnv, AuthEnv, RedisEnv, StorageEnv, PaymentEnv, InternalEnv, T.Object({ PORT: T.Number({ default: 4000 }) })]),
);
