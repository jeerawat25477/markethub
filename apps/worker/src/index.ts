import { sql } from "drizzle-orm";
import { client, db } from "@repo/db";
import { createRedis } from "@repo/queue";
import type { HealthResponse } from "@repo/contracts";
import { env } from "./env";
import { startEmailWorker } from "./jobs/email";
import { startMaintenanceWorker } from "./jobs/maintenance";
import { startImportsWorker } from "./jobs/imports";
import { startMediaWorker } from "./jobs/media";
import { startPaymentsWorker } from "./jobs/payments";
import { startOutboxDispatcher } from "./outbox";

const workers = [startEmailWorker(), await startMaintenanceWorker(), startPaymentsWorker(), startMediaWorker(), startImportsWorker()];
const dispatcher = startOutboxDispatcher();
const redis = createRedis(env.REDIS_URL);

async function probe(fn: () => Promise<unknown>) {
  const started = performance.now();
  try {
    await fn();
    return { ok: true, latencyMs: Math.round(performance.now() - started) };
  } catch (error) {
    return { ok: false, latencyMs: Math.round(performance.now() - started), error: String(error) };
  }
}

const server = Bun.serve({
  port: env.WORKER_HEALTH_PORT,
  routes: {
    "/health": async () => {
      const checks = {
        database: await probe(() => db.execute(sql`select 1`)),
        redis: await probe(async () => {
          if (redis.status === "wait") await redis.connect();
          return redis.ping();
        }),
        workers: { ok: workers.every((w) => w.isRunning()), latencyMs: 0 },
      };
      const ok = Object.values(checks).every((c) => c.ok);
      const body: HealthResponse = { status: ok ? "ok" : "degraded", service: "worker", checks };
      return Response.json(body, { status: ok ? 200 : 503 });
    },
  },
});

console.log(`Worker running · queues: email, maintenance, payments, media, imports · outbox dispatcher on · health http://localhost:${server.port}/health`);

async function shutdown(signal: string) {
  console.log(`[worker] ${signal} received, draining…`);
  await dispatcher.close();
  await Promise.all(workers.map((w) => w.close()));
  redis.disconnect();
  await client.end({ timeout: 5 });
  server.stop();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
