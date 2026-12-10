import { createHash } from "node:crypto";
import { db, schema } from "@repo/db";
import { and, eq } from "drizzle-orm";
import type { Tx } from "../modules/cart/queries";

/**
 * `Idempotency-Key` support (systemPatterns.md): the first request with a key does the
 * work and stores its response in the same transaction; a repeat with the same key and
 * body gets that response back instead of a second order. Failed attempts leave no
 * trace, so the same key can be retried after fixing the problem.
 */
export class IdempotencyError extends Error {
  constructor(
    readonly code: "idempotency_key_required" | "idempotency_key_reused" | "request_in_progress",
    readonly status: 400 | 409 | 422,
  ) {
    super(code);
  }
}

const KEY = /^[A-Za-z0-9_-]{8,128}$/;

export async function idempotent<T>(
  opts: { userId: string; scope: string; key: string | null; request: unknown },
  run: (tx: Tx) => Promise<T>,
): Promise<{ body: T; replayed: boolean }> {
  if (!opts.key || !KEY.test(opts.key)) throw new IdempotencyError("idempotency_key_required", 400);
  const requestHash = createHash("sha256").update(JSON.stringify(opts.request)).digest("hex");
  const where = and(
    eq(schema.idempotencyKeys.userId, opts.userId),
    eq(schema.idempotencyKeys.scope, opts.scope),
    eq(schema.idempotencyKeys.key, opts.key),
  );

  // Claim the key first (outside the work's transaction) so a concurrent repeat sees it
  const [claimed] = await db
    .insert(schema.idempotencyKeys)
    .values({ userId: opts.userId, scope: opts.scope, key: opts.key, requestHash })
    .onConflictDoNothing()
    .returning({ id: schema.idempotencyKeys.id });

  if (!claimed) {
    const [existing] = await db.select().from(schema.idempotencyKeys).where(where);
    if (!existing) throw new IdempotencyError("request_in_progress", 409); // the first attempt just failed; retry
    if (existing.requestHash !== requestHash) throw new IdempotencyError("idempotency_key_reused", 422);
    if (existing.responseStatus === null) throw new IdempotencyError("request_in_progress", 409);
    return { body: existing.responseBody as T, replayed: true };
  }

  try {
    const body = await db.transaction(async (tx) => {
      const result = await run(tx);
      await tx.update(schema.idempotencyKeys).set({ responseStatus: 200, responseBody: result as object }).where(eq(schema.idempotencyKeys.id, claimed.id));
      return result;
    });
    return { body, replayed: false };
  } catch (err) {
    await db.delete(schema.idempotencyKeys).where(eq(schema.idempotencyKeys.id, claimed.id));
    throw err;
  }
}
