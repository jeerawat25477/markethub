import { sql } from "drizzle-orm";
import { db } from "@repo/db";
import { createQueue, isOutboxEventType, OUTBOX_ROUTES, type QueueName } from "@repo/queue";
import { env } from "./env";

const BATCH = 50;
const MAX_ATTEMPTS = 10;

type Row = { id: string; type: string; payload: unknown; attempts: number };

/**
 * Moves pending outbox rows into BullMQ. Rows are claimed with
 * FOR UPDATE SKIP LOCKED, so several dispatchers can run side by side,
 * and the BullMQ job id is the row id, so a retry never enqueues twice.
 */
export function startOutboxDispatcher() {
  const queues = new Map<QueueName, ReturnType<typeof createQueue>>();
  const queueFor = (name: QueueName) => {
    let q = queues.get(name);
    if (!q) queues.set(name, (q = createQueue(name, env.REDIS_URL)));
    return q;
  };

  let running = false;
  let stopped = false;

  async function tick() {
    if (running || stopped) return;
    running = true;
    try {
      await db.transaction(async (tx) => {
        const rows = (await tx.execute(sql`
          select id, type, payload, attempts from outbox_events
          where status = 'pending' and available_at <= now()
          order by available_at
          limit ${BATCH}
          for update skip locked
        `)) as unknown as Row[];

        for (const row of rows) {
          try {
            if (!isOutboxEventType(row.type)) throw new Error(`No outbox route for "${row.type}"`);
            const route = OUTBOX_ROUTES[row.type];
            await queueFor(route.queue).add(route.job, row.payload, { jobId: row.id });
            await tx.execute(sql`
              update outbox_events set status = 'dispatched', dispatched_at = now(), attempts = attempts + 1
              where id = ${row.id}`);
          } catch (error) {
            const attempts = row.attempts + 1;
            const giveUp = attempts >= MAX_ATTEMPTS;
            await tx.execute(sql`
              update outbox_events
              set attempts = ${attempts}, last_error = ${String(error)},
                  status = ${giveUp ? "failed" : "pending"},
                  available_at = now() + make_interval(secs => ${Math.min(2 ** attempts, 300)})
              where id = ${row.id}`);
            console.error(`[outbox] ${row.type} ${row.id} attempt ${attempts} failed`, error);
          }
        }
        if (rows.length) console.log(`[outbox] dispatched ${rows.length} event(s)`);
      });
    } catch (error) {
      console.error("[outbox] tick failed", error);
    } finally {
      running = false;
    }
  }

  const timer = setInterval(tick, env.OUTBOX_POLL_MS);
  return {
    async close() {
      stopped = true;
      clearInterval(timer);
      while (running) await Bun.sleep(50);
      await Promise.all([...queues.values()].map((q) => q.close()));
    },
  };
}
