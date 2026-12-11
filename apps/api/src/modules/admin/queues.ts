/** Job queue health and retrying failed jobs (permission queues:manage). */
import { sql } from "drizzle-orm";
import type { FailedJobList, QueueOverview } from "@repo/contracts";
import { createQueue, QUEUES, type QueueName } from "@repo/queue";
import { db } from "@repo/db";
import { env } from "../../env";
import { audit } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { rows } from "../cart/queries";
import { adminActor, iso } from "./common";

const NAMES = Object.values(QUEUES) as QueueName[];
const cache = new Map<QueueName, ReturnType<typeof createQueue>>();
function queue(name: string) {
  if (!(NAMES as string[]).includes(name)) throw new DomainError("not_found", 404);
  const n = name as QueueName;
  if (!cache.has(n)) cache.set(n, createQueue(n, env.REDIS_URL));
  return cache.get(n)!;
}

export async function failedTotal(): Promise<number> {
  const counts = await Promise.all(NAMES.map((n) => queue(n).getFailedCount()));
  return counts.reduce((a, b) => a + b, 0);
}

export async function overview(): Promise<QueueOverview> {
  const queues = await Promise.all(
    NAMES.map(async (name) => {
      const q = queue(name);
      const c = await q.getJobCounts("waiting", "active", "delayed", "failed", "completed");
      const schedulers = await q.getJobSchedulers(0, 50);
      return {
        name,
        counts: { waiting: c.waiting ?? 0, active: c.active ?? 0, delayed: c.delayed ?? 0, failed: c.failed ?? 0, completed: c.completed ?? 0 },
        schedulers: schedulers.map((s) => ({ key: s.key, pattern: s.pattern ?? null, next: s.next ? new Date(s.next).toISOString() : null })),
      };
    }),
  );
  const [o] = await rows<{ pending: number; failed: number; oldest: Date | null }>(sql`
    select count(*) filter (where status = 'pending')::int as pending, count(*) filter (where status = 'failed')::int as failed,
      min(created_at) filter (where status = 'pending') as oldest
    from outbox_events`);
  return { queues, outbox: { pending: o!.pending, failed: o!.failed, oldestPendingAt: iso(o!.oldest) } };
}

const preview = (data: unknown) => {
  const text = JSON.stringify(data ?? null);
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
};

export async function failed(name: string): Promise<FailedJobList> {
  const q = queue(name);
  const [jobs, total] = await Promise.all([q.getFailed(0, 49), q.getFailedCount()]);
  return {
    items: jobs.filter(Boolean).map((j) => ({
      id: String(j.id),
      name: j.name,
      reason: j.failedReason ?? "",
      attempts: j.attemptsMade,
      failedAt: j.finishedOn ? new Date(j.finishedOn).toISOString() : null,
      data: preview(j.data),
    })),
    total,
  };
}

export async function retryOne(adminId: string, name: string, jobId: string) {
  const job = await queue(name).getJob(jobId);
  if (!job) throw new DomainError("not_found", 404);
  if (!(await job.isFailed())) throw new DomainError("not_failed", 409);
  await job.retry("failed");
  await audit(db, adminActor(adminId), "queue.retry", "queue", name, { jobId, job: job.name });
  return { retried: 1 };
}

export async function retryAll(adminId: string, name: string) {
  const q = queue(name);
  const count = await q.getFailedCount();
  if (count) await q.retryJobs({ state: "failed", count: 1000 });
  await audit(db, adminActor(adminId), "queue.retry_all", "queue", name, { count });
  return { retried: count };
}
