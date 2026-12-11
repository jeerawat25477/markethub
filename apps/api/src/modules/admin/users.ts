/**
 * Users and roles. Roles are fixed in code (packages/auth/src/permissions.ts); an admin moves
 * a user between them, and bans or unbans. A ban signs the user out everywhere at once
 * (sessions live only in Postgres). An admin cannot change or ban themself, and the last
 * active admin cannot be demoted or banned.
 */
import { sql } from "drizzle-orm";
import type { AdminUserDetail, AdminUserList, AdminUserRow, RoleMatrix, UserRole } from "@repo/contracts";
import { GRANTS, PERMISSIONS, ROLES, roleOf } from "@repo/auth";
import { db } from "@repo/db";
import { audit } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { type Executor, rows } from "../cart/queries";
import { adminActor, iso, like, money, paginate } from "./common";

type Row = {
  id: string; name: string; email: string; role: string | null; emailVerified: boolean; banned: boolean | null; banReason: string | null;
  storeId: string | null; storeName: string | null; createdAt: Date;
};
const SELECT = sql`
  select u.id, u.name, u.email, u.role, u.email_verified as "emailVerified", u.banned, u.ban_reason as "banReason",
    st.id as "storeId", st.name as "storeName", u.created_at as "createdAt"
  from "user" u
  left join lateral (select s.id, s.name from store_members m join stores s on s.id = m.store_id where m.user_id = u.id limit 1) st on true`;

const toRow = (r: Row): AdminUserRow => ({
  id: r.id,
  name: r.name,
  email: r.email,
  role: roleOf(r),
  emailVerified: r.emailVerified,
  banned: r.banned === true,
  banReason: r.banned ? r.banReason : null,
  store: r.storeId ? { id: r.storeId, name: r.storeName! } : null,
  createdAt: iso(r.createdAt)!,
});

export async function list(query: { q?: string; role?: UserRole; banned?: "1" | "0"; page?: number }): Promise<AdminUserList> {
  const term = like(query.q);
  // Users without a role are customers (roleOf)
  const role = query.role === "customer" ? sql`and coalesce(u.role, 'customer') not in ('seller', 'admin')` : query.role ? sql`and u.role = ${query.role}` : sql``;
  const where = sql`where true ${role}
    ${query.banned === "1" ? sql`and u.banned` : query.banned === "0" ? sql`and not coalesce(u.banned, false)` : sql``}
    ${term ? sql`and (u.email ilike ${term} or u.name ilike ${term})` : sql``}`;
  const pg = await paginate(sql`from "user" u ${where}`, query.page);
  const list = await rows<Row>(sql`${SELECT} ${where} order by u.created_at desc, u.id limit ${pg.limit} offset ${pg.offset}`);
  return { items: list.map(toRow), page: pg.page, pageCount: pg.pageCount, total: pg.total };
}

export async function detail(id: string, ex: Executor = db): Promise<AdminUserDetail> {
  const [r] = await rows<Row>(sql`${SELECT} where u.id = ${id}`, ex);
  if (!r) throw new DomainError("not_found", 404);
  const [s] = await rows<{ n: number }>(sql`select count(*)::int as n from session where user_id = ${id} and expires_at > now()`, ex);
  const orders = await rows<{ id: string; number: string; status: AdminUserDetail["orders"][number]["status"]; total: number; createdAt: Date }>(sql`
    select id, number, status, total_amount as total, created_at as "createdAt" from orders where user_id = ${id} order by created_at desc limit 10`, ex);
  return { ...toRow(r), sessions: s!.n, orders: orders.map((o) => ({ ...o, total: money(o.total), createdAt: iso(o.createdAt)! })) };
}

export function roleMatrix(): RoleMatrix {
  return { permissions: [...PERMISSIONS], roles: ROLES.map((role) => ({ role, permissions: [...GRANTS[role]] })) };
}

/** Locks the target and refuses changes to oneself. */
async function lockTarget(ex: Executor, adminId: string, id: string) {
  if (id === adminId) throw new DomainError("cannot_change_self", 409);
  const [u] = await rows<{ role: string | null; banned: boolean | null }>(sql`select role, banned from "user" where id = ${id} for update`, ex);
  if (!u) throw new DomainError("not_found", 404);
  return u;
}

/** An admin who is losing admin rights must not be the last active one. Admin rows are locked to make this safe. */
async function assertAnotherAdmin(ex: Executor, id: string) {
  const others = await rows<{ id: string }>(sql`
    select id from "user" where role = 'admin' and not coalesce(banned, false) and id <> ${id} for update`, ex);
  if (!others.length) throw new DomainError("last_admin", 409);
}

export async function setRole(adminId: string, id: string, role: UserRole) {
  return db.transaction(async (tx) => {
    const u = await lockTarget(tx, adminId, id);
    const from = roleOf(u);
    if (from === role) return detail(id, tx);
    if (from === "admin") await assertAnotherAdmin(tx, id);
    if (role === "seller") {
      // Seller rights only make sense with a store (ADR-031): stores are opened through an application
      const [m] = await rows<{ n: number }>(sql`select count(*)::int as n from store_members where user_id = ${id}`, tx);
      if (!m!.n) throw new DomainError("no_store", 422);
    }
    await tx.execute(sql`update "user" set role = ${role}, updated_at = now() where id = ${id}`);
    await audit(tx, adminActor(adminId), "user.set_role", "user", id, { from, to: role });
    return detail(id, tx);
  });
}

export async function ban(adminId: string, id: string, reason: string) {
  return db.transaction(async (tx) => {
    const u = await lockTarget(tx, adminId, id);
    if (u.banned) throw new DomainError("already_banned", 409);
    if (roleOf(u) === "admin") await assertAnotherAdmin(tx, id);
    const why = reason.trim();
    await tx.execute(sql`update "user" set banned = true, ban_reason = ${why}, ban_expires = null, updated_at = now() where id = ${id}`);
    const ended = await rows<{ id: string }>(sql`delete from session where user_id = ${id} returning id`, tx);
    await audit(tx, adminActor(adminId), "user.ban", "user", id, { reason: why, sessionsEnded: ended.length });
    return detail(id, tx);
  });
}

export async function unban(adminId: string, id: string) {
  return db.transaction(async (tx) => {
    const u = await lockTarget(tx, adminId, id);
    if (!u.banned) throw new DomainError("not_banned", 409);
    await tx.execute(sql`update "user" set banned = false, ban_reason = null, ban_expires = null, updated_at = now() where id = ${id}`);
    await audit(tx, adminActor(adminId), "user.unban", "user", id);
    return detail(id, tx);
  });
}
