import { Worker } from "bullmq";
import { sql } from "drizzle-orm";
import { couponUses, db, stock } from "@repo/db";
import { createQueue, QUEUES, redisConnection } from "@repo/queue";
import { env } from "../env";
import { autoDeliverShipments, releaseLedger } from "./imports";

/** Guest carts expire 30 days after their last change; removing them cascades to their lines. */
export async function deleteExpiredGuestCarts(): Promise<number> {
  const removed = (await db.execute(sql`delete from carts where guest_token_hash is not null and expires_at < now() returning id`)) as unknown[];
  return removed.length;
}

const BATCH = 100;

/**
 * Gives back stock held by unpaid orders past their time limit. Status and time are read
 * from the database (never from the job), each order is locked, and orders another
 * transaction is working on (a payment webhook) are skipped until the next run. The
 * order stays `pending_payment` for a grace hour: a late payment then takes the stock
 * again or is refunded (apps/api/src/modules/payments/settle.ts).
 */
export async function releaseExpiredReservations(): Promise<number> {
  return db.transaction(async (tx) => {
    const due = (await tx.execute(sql`
      select o.id from orders o
      where o.status = 'pending_payment' and o.payment_expires_at < now()
        and exists (select 1 from stock_reservations r where r.order_id = o.id and r.status = 'active' and r.expires_at < now())
      order by o.payment_expires_at limit ${BATCH}
      for update of o skip locked`)) as unknown as { id: string }[];
    let released = 0;
    for (const o of due) released += await stock.release(tx, o.id);
    return released;
  });
}

/** How long after its time limit an unpaid order is finally cancelled. */
export const ORDER_GRACE_MINUTES = 60;

/**
 * Cancels orders still unpaid an hour after their time limit (pending_payment → cancelled,
 * payment pending → failed), releasing any stock and coupon uses they still hold.
 */
export async function expireUnpaidOrders(): Promise<number> {
  return db.transaction(async (tx) => {
    const due = (await tx.execute(sql`
      select id from orders
      where status = 'pending_payment' and payment_expires_at < now() - make_interval(mins => ${ORDER_GRACE_MINUTES})
      order by payment_expires_at limit ${BATCH}
      for update skip locked`)) as unknown as { id: string }[];
    for (const o of due) {
      await stock.release(tx, o.id);
      await couponUses.release(tx, o.id);
      await tx.execute(sql`update payments set status = 'failed', updated_at = now() where order_id = ${o.id} and status = 'pending'`);
      await tx.execute(sql`
        update orders set status = 'cancelled', cancelled_at = now(), cancel_reason = 'payment_timeout', updated_at = now()
        where id = ${o.id} and status = 'pending_payment'`);
    }
    return due.length;
  });
}

const JOBS = {
  "carts.cleanup": { run: deleteExpiredGuestCarts, pattern: "0 3 * * *" },
  "reservations.release": { run: releaseExpiredReservations, pattern: "* * * * *" },
  "orders.expire": { run: expireUnpaidOrders, pattern: "*/15 * * * *" },
  "shipments.auto_deliver": { run: autoDeliverShipments, pattern: "17 * * * *" },
  "ledger.release": { run: releaseLedger, pattern: "37 * * * *" },
} as const;

/**
 * Repeatable housekeeping. The schedules are upserted on every start, so several
 * worker instances share one schedule instead of each adding their own.
 */
export async function startMaintenanceWorker() {
  const queue = createQueue(QUEUES.maintenance, env.REDIS_URL);
  for (const [name, job] of Object.entries(JOBS)) await queue.upsertJobScheduler(name, { pattern: job.pattern, tz: "UTC" }, { name });
  await queue.close();

  const worker = new Worker(
    QUEUES.maintenance,
    async (job) => {
      const entry = JOBS[job.name as keyof typeof JOBS];
      if (!entry) throw new Error(`unknown maintenance job ${job.name}`);
      return { count: await entry.run() };
    },
    { connection: redisConnection(env.REDIS_URL), concurrency: 1 },
  );
  // Frequent jobs only log when they changed something
  worker.on("completed", (job, result) => result.count > 0 && console.log(`[maintenance] ${job.name} ${JSON.stringify(result)}`));
  worker.on("failed", (job, err) => console.error(`[maintenance] ${job?.name} failed`, err.message));
  return worker;
}
