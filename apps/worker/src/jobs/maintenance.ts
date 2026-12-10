import { Worker } from "bullmq";
import { sql } from "drizzle-orm";
import { db } from "@repo/db";
import { createQueue, QUEUES, redisConnection } from "@repo/queue";
import { env } from "../env";

/** Guest carts expire 30 days after their last change; removing them cascades to their lines. */
export async function deleteExpiredGuestCarts(): Promise<number> {
  const removed = (await db.execute(sql`delete from carts where guest_token_hash is not null and expires_at < now() returning id`)) as unknown[];
  return removed.length;
}

const JOBS = { "carts.cleanup": deleteExpiredGuestCarts } as const;

/**
 * Repeatable housekeeping. The schedule is upserted on every start, so several
 * worker instances share one schedule instead of each adding their own.
 */
export async function startMaintenanceWorker() {
  const queue = createQueue(QUEUES.maintenance, env.REDIS_URL);
  await queue.upsertJobScheduler("carts.cleanup", { pattern: "0 3 * * *", tz: "UTC" }, { name: "carts.cleanup" });
  await queue.close();

  const worker = new Worker(
    QUEUES.maintenance,
    async (job) => {
      const run = JOBS[job.name as keyof typeof JOBS];
      if (!run) throw new Error(`unknown maintenance job ${job.name}`);
      return { removed: await run() };
    },
    { connection: redisConnection(env.REDIS_URL), concurrency: 1 },
  );
  worker.on("completed", (job, result) => console.log(`[maintenance] ${job.name} ${JSON.stringify(result)}`));
  worker.on("failed", (job, err) => console.error(`[maintenance] ${job?.name} failed`, err.message));
  return worker;
}
