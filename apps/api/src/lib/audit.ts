import { schema } from "@repo/db";
import type { Executor } from "../modules/cart/queries";

export type Actor = { type: "user"; id: string } | { type: "system"; id?: string };

/** Appends to `audit_logs` (inside the caller's transaction when one is passed). */
export async function audit(ex: Executor, actor: Actor, action: string, entity: string, entityId: string, data: Record<string, unknown> = {}) {
  await ex.insert(schema.auditLogs).values({ actorType: actor.type, actorId: actor.id ?? null, action, entity, entityId, data });
}
