/** The audit log, newest first, paged by a (created_at, id) cursor so new rows never shift a page. */
import { type SQL, sql } from "drizzle-orm";
import type { AuditEntryDto, AuditList } from "@repo/contracts";
import { rows } from "../cart/queries";
import { iso } from "./common";

const PAGE = 50;
type Row = {
  id: string; actorType: "user" | "system"; actorId: string | null; name: string | null; email: string | null;
  action: string; entity: string; entityId: string; data: Record<string, unknown>; createdAt: Date | string;
  /** created_at as Postgres prints it, microseconds included, for the cursor. */
  cursorAt: string;
};
const SELECT = sql`
  select a.id, a.actor_type as "actorType", a.actor_id as "actorId", u.name, u.email, a.action, a.entity, a.entity_id as "entityId",
    a.data, a.created_at as "createdAt", a.created_at::text as "cursorAt"
  from audit_logs a left join "user" u on u.id = a.actor_id`;

const toDto = (r: Row): AuditEntryDto => ({
  id: r.id,
  actorType: r.actorType,
  actor: r.actorId && r.name ? { id: r.actorId, name: r.name, email: r.email! } : null,
  action: r.action,
  entity: r.entity,
  entityId: r.entityId,
  data: r.data ?? {},
  createdAt: iso(r.createdAt)!,
});

/** Postgres's own text form keeps microseconds, so no row is skipped or repeated between pages. */
export const encodeCursor = (at: string, id: string) => Buffer.from(`${at}|${id}`).toString("base64url");
const PG_TIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?([+-]\d{2}(:?\d{2})?|Z)$/;
export function decodeCursor(cursor: string): { at: string; id: string } | null {
  const [at, id] = Buffer.from(cursor, "base64url").toString().split("|");
  if (!at || !id || !PG_TIME.test(at) || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return { at, id };
}

export async function listAudit(query: { entity?: string; entityId?: string; action?: string; actor?: string; cursor?: string }): Promise<AuditList> {
  const after = query.cursor ? decodeCursor(query.cursor) : null;
  const conds: SQL[] = [];
  if (query.entity) conds.push(sql`a.entity = ${query.entity}`);
  if (query.entityId) conds.push(sql`a.entity_id = ${query.entityId}`);
  // "product." finds every product action; a full name finds just that one
  if (query.action) conds.push(query.action.endsWith(".") ? sql`a.action like ${`${query.action}%`}` : sql`a.action = ${query.action}`);
  if (query.actor) conds.push(sql`a.actor_id = ${query.actor}`);
  if (after) conds.push(sql`(a.created_at, a.id) < (${after.at}::timestamptz, ${after.id}::uuid)`);
  const where = conds.length ? sql`where ${sql.join(conds, sql` and `)}` : sql``;
  const list = await rows<Row>(sql`${SELECT} ${where} order by a.created_at desc, a.id desc limit ${PAGE + 1}`);
  const page = list.slice(0, PAGE);
  const last = page.at(-1);
  return { items: page.map(toDto), nextCursor: list.length > PAGE && last ? encodeCursor(last.cursorAt, last.id) : null };
}

/** Everything recorded about some entities, oldest first (an order page's history). */
export async function auditFor(groups: { entity: string; ids: string[] }[]): Promise<AuditEntryDto[]> {
  const parts = groups.filter((g) => g.ids.length).map((g) => sql`(a.entity = ${g.entity} and a.entity_id in (${sql.join(g.ids.map((id) => sql`${id}`), sql`, `)}))`);
  if (!parts.length) return [];
  const list = await rows<Row>(sql`${SELECT} where ${sql.join(parts, sql` or `)} order by a.created_at, a.id limit 200`);
  return list.map(toDto);
}
