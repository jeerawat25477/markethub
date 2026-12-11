import { Worker } from "bullmq";
import { assertPayload, CatalogImportJob, QUEUES, redisConnection, SIGNATURE_HEADER, signWebhook } from "@repo/queue";
import { env } from "../env";

/**
 * Asks the API to run a seller's CSV import (ADR-034): catalog writes stay in the API,
 * the worker only gives the job retries and runs it off the request path.
 */
export async function runCatalogImport(data: CatalogImportJob) {
  const body = JSON.stringify(data);
  const res = await fetch(`${env.API_INTERNAL_URL}/api/internal/jobs/catalog-import`, {
    method: "POST",
    headers: { "content-type": "application/json", [SIGNATURE_HEADER]: signWebhook(env.INTERNAL_JOB_SECRET, body) },
    body,
    signal: AbortSignal.timeout(5 * 60_000),
  });
  const answer = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`import answered ${res.status} ${JSON.stringify(answer)}`);
  return answer as { status: string };
}

export function startImportsWorker() {
  const worker = new Worker(QUEUES.imports, (job) => runCatalogImport(assertPayload(CatalogImportJob, job.data)), {
    connection: redisConnection(env.REDIS_URL),
    concurrency: 1,
  });
  worker.on("completed", (job, out) => console.log(`[imports] ${job.data.importId} → ${out.status}`));
  worker.on("failed", (job, err) => console.error(`[imports] failed job=${job?.id} attempt=${job?.attemptsMade}`, err.message));
  return worker;
}
