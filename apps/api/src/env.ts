import { AuthEnv, parseEnv, RedisEnv, RuntimeEnv, StorageEnv, T } from "@repo/config";

export const env = parseEnv(
  T.Composite([RuntimeEnv, AuthEnv, RedisEnv, StorageEnv, T.Object({ PORT: T.Number({ default: 4000 }) })]),
);
