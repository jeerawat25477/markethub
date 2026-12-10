import { Worker } from "bullmq";
import { assertPayload, MockWebhookJob, mockWebhookBody, QUEUES, redisConnection, SIGNATURE_HEADER, signWebhook } from "@repo/queue";
import { env } from "../env";

/**
 * Plays the mock payment gateway's server (ADR-002): posts a signed webhook with the
 * payment result to the API, the way Stripe or Omise would. A non-2xx answer throws,
 * so BullMQ retries with backoff; the API ignores repeats by event id.
 */
export async function deliverMockWebhook(data: MockWebhookJob): Promise<{ status: number; result: unknown }> {
  const body = mockWebhookBody(data);
  const res = await fetch(`${env.API_INTERNAL_URL}/api/payments/webhook/mock`, {
    method: "POST",
    headers: { "content-type": "application/json", [SIGNATURE_HEADER]: signWebhook(env.MOCK_PAYMENT_SECRET, body) },
    body,
  });
  const answer = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`webhook answered ${res.status} ${JSON.stringify(answer)}`);
  return { status: res.status, result: answer };
}

export function startPaymentsWorker() {
  const worker = new Worker(QUEUES.payments, (job) => deliverMockWebhook(assertPayload(MockWebhookJob, job.data)), {
    connection: redisConnection(env.REDIS_URL),
    concurrency: 5,
  });
  worker.on("completed", (job, out) => console.log(`[payments] webhook ${job.data.outcome} ref=${job.data.providerRef} → ${JSON.stringify(out.result)}`));
  worker.on("failed", (job, err) => console.error(`[payments] webhook failed job=${job?.id} attempt=${job?.attemptsMade}`, err.message));
  return worker;
}
