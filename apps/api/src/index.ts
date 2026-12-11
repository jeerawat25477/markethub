import { client } from "@repo/db";
import { app } from "./app";
import { env } from "./env";
import { redis } from "./lib/services";

app.listen(env.PORT);
console.log(`API running at http://${app.server?.hostname}:${app.server?.port}`);

/** On SIGTERM (a deploy or scale-down): finish requests in flight, then close Redis and the pool. */
async function shutdown(signal: string) {
  console.log(`[api] ${signal} received, draining…`);
  await app.stop();
  redis.disconnect();
  await client.end({ timeout: 5 });
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

export type { App } from "./app";
