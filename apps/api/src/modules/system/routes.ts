import { Elysia, t } from "elysia";
import { sql } from "drizzle-orm";
import { db } from "@repo/db";
import { brand } from "@repo/config/brand";
import { ErrorResponse, HealthResponse, TestEmailBody, TestEmailResponse } from "@repo/contracts";
import { env } from "../../env";
import { enqueueOutbox } from "../../lib/outbox";
import { emailQueue, redis, storage } from "../../lib/services";

async function probe(fn: () => Promise<unknown>) {
  const started = performance.now();
  try {
    await fn();
    return { ok: true, latencyMs: Math.round(performance.now() - started) };
  } catch (error) {
    return { ok: false, latencyMs: Math.round(performance.now() - started), error: String(error) };
  }
}

export const systemRoutes = new Elysia({ prefix: "/api" })
  // Liveness for container health checks: the process answers. /health also checks every dependency
  .get("/health/live", () => ({ status: "ok" as const }), { response: { 200: t.Object({ status: t.Literal("ok") }) } })
  .get(
    "/health",
    async ({ set }) => {
      const [database, cache, objectStorage, worker] = await Promise.all([
        probe(() => db.execute(sql`select 1`)),
        probe(async () => {
          if (redis.status === "wait") await redis.connect();
          return redis.ping();
        }),
        probe(() => storage.ping()),
        probe(async () => {
          // Workers register themselves in Redis, so this sees the separate worker process
          if ((await emailQueue.getWorkersCount()) === 0) throw new Error("no worker is listening on the email queue");
        }),
      ]);
      const checks = { database, redis: cache, storage: objectStorage, worker };
      const ok = Object.values(checks).every((c) => c.ok);
      if (!ok) set.status = 503;
      return { status: ok ? ("ok" as const) : ("degraded" as const), service: "api", checks };
    },
    { response: { 200: HealthResponse, 503: HealthResponse } },
  )
  // Development helper: proves the outbox -> BullMQ -> worker -> SMTP chain end to end.
  .post(
    "/dev/test-email",
    async ({ body, status }) => {
      if (env.NODE_ENV === "production") return status(404, { error: "not found" });
      const outboxEventId = await enqueueOutbox("email.send", {
        to: body.to,
        subject: `${brand.name}: ทดสอบระบบอีเมล`,
        text: "ถ้าคุณเห็นอีเมลนี้ แปลว่า API → outbox → BullMQ → worker → SMTP ทำงานครบ",
      });
      return { outboxEventId };
    },
    { body: TestEmailBody, response: { 200: TestEmailResponse, 404: ErrorResponse } },
  );
