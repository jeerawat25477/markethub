import { db, schema } from "@repo/db";
import { assertPayload, OUTBOX_ROUTES, type OutboxEventType, type OutboxPayload } from "@repo/queue";

type Executor = Pick<typeof db, "insert">;

/**
 * Record an event for the worker. Pass the surrounding transaction as `tx` so the
 * event commits (or rolls back) together with the business change.
 */
export async function enqueueOutbox<E extends OutboxEventType>(
  type: E,
  payload: OutboxPayload<E>,
  tx: Executor = db,
) {
  assertPayload(OUTBOX_ROUTES[type].schema, payload);
  const [row] = await tx.insert(schema.outboxEvents).values({ type, payload }).returning({ id: schema.outboxEvents.id });
  return row!.id;
}
