/**
 * Stores (ADR-046) and payouts (ADR-047). Suspending a store hides its products from
 * shoppers (catalog and cart already require stores.status = 'active') and blocks its
 * catalogue changes, but it can still ship what was paid for and answer returns.
 */
import { sql } from "drizzle-orm";
import type { AdminStoreDetail, AdminStoreList, AdminStoreRow, PayoutBody, PayoutDto, PayoutList } from "@repo/contracts";
import { db, ledger } from "@repo/db";
import { audit } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { rows } from "../cart/queries";
import { notifyStore } from "../notifications/notify";
import { adminActor, iso, like, money, paginate } from "./common";

type StoreRow = {
  id: string; slug: string; name: string; status: "active" | "suspended"; ownerId: string | null; ownerName: string | null; ownerEmail: string | null;
  activeProducts: number; sales: number; pending: number; available: number; suspendedReason: string | null; suspendedAt: Date | null; createdAt: Date;
};

const SELECT = sql`
  select s.id, s.slug, s.name, s.status, u.id as "ownerId", u.name as "ownerName", u.email as "ownerEmail",
    (select count(*) from products p where p.store_id = s.id and p.status = 'active' and p.deleted_at is null)::int as "activeProducts",
    coalesce(l.sales, 0)::int as sales, coalesce(l.pending, 0)::int as pending, coalesce(l.available, 0)::int as available,
    s.suspended_reason as "suspendedReason", s.suspended_at as "suspendedAt", s.created_at as "createdAt"`;
const FROM = sql`from stores s left join "user" u on u.id = s.owner_user_id
  left join lateral (
    select sum(amount) filter (where type = 'sale') as sales,
      sum(amount) filter (where bucket = 'pending') as pending,
      sum(amount) filter (where bucket = 'available') as available
    from seller_ledger_entries e where e.store_id = s.id) l on true`;

function toRow(r: StoreRow): AdminStoreRow {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    status: r.status,
    owner: r.ownerId ? { id: r.ownerId, name: r.ownerName!, email: r.ownerEmail! } : null,
    activeProducts: r.activeProducts,
    sales: money(r.sales),
    pending: money(r.pending),
    available: money(r.available),
    suspendedReason: r.suspendedReason,
    createdAt: iso(r.createdAt)!,
  };
}

export async function list(query: { status?: "active" | "suspended"; q?: string; page?: number }): Promise<AdminStoreList> {
  const term = like(query.q);
  const where = sql`where true ${query.status ? sql`and s.status = ${query.status}` : sql``}
    ${term ? sql`and (s.name ilike ${term} or s.slug ilike ${term} or u.email ilike ${term})` : sql``}`;
  const pg = await paginate(sql`from stores s left join "user" u on u.id = s.owner_user_id ${where}`, query.page);
  const list = await rows<StoreRow>(sql`${SELECT} ${FROM} ${where} order by s.created_at desc, s.id limit ${pg.limit} offset ${pg.offset}`);
  return { items: list.map(toRow), page: pg.page, pageCount: pg.pageCount, total: pg.total };
}

const PAYOUT_SELECT = sql`
  select p.id, s.id as "storeId", s.name as "storeName", p.amount, p.reference, p.note, u.name as "createdBy", p.created_at as "createdAt"
  from seller_payouts p join stores s on s.id = p.store_id left join "user" u on u.id = p.created_by`;
type PayoutRow = { id: string; storeId: string; storeName: string; amount: number; reference: string; note: string | null; createdBy: string | null; createdAt: Date };
const toPayout = (r: PayoutRow): PayoutDto => ({
  id: r.id,
  store: { id: r.storeId, name: r.storeName },
  amount: money(r.amount),
  reference: r.reference,
  note: r.note,
  createdBy: r.createdBy,
  createdAt: iso(r.createdAt)!,
});

export async function detail(id: string): Promise<AdminStoreDetail> {
  const [r] = await rows<StoreRow>(sql`${SELECT} ${FROM} where s.id = ${id}`);
  if (!r) throw new DomainError("not_found", 404);
  const members = await rows<{ id: string; name: string; email: string; role: string }>(sql`
    select u.id, u.name, u.email, m.role from store_members m join "user" u on u.id = m.user_id where m.store_id = ${id} order by m.created_at`);
  const payouts = await rows<PayoutRow>(sql`${PAYOUT_SELECT} where p.store_id = ${id} order by p.created_at desc limit 20`);
  const [counts] = await rows<AdminStoreDetail["counts"]>(sql`
    select (select count(*) from seller_orders so join orders o on o.id = so.order_id where so.store_id = ${id} and o.paid_at is not null)::int as orders,
      (select count(*) from returns r join seller_orders so on so.id = r.seller_order_id
        where so.store_id = ${id} and r.status in ('requested', 'approved', 'shipped_back', 'received'))::int as "openReturns",
      (select count(*) from products where store_id = ${id} and status = 'pending_review' and deleted_at is null)::int as "productsToReview"`);
  return { ...toRow(r), suspendedAt: iso(r.suspendedAt), members, payouts: payouts.map(toPayout), counts: counts! };
}

async function lockStore(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], id: string) {
  const [s] = await rows<{ status: "active" | "suspended"; name: string }>(sql`select status, name from stores where id = ${id} for update`, tx);
  if (!s) throw new DomainError("not_found", 404);
  return s;
}

export async function suspend(adminId: string, id: string, reason: string) {
  await db.transaction(async (tx) => {
    const s = await lockStore(tx, id);
    if (s.status === "suspended") throw new DomainError("already_suspended", 409);
    const why = reason.trim();
    await tx.execute(sql`update stores set status = 'suspended', suspended_reason = ${why}, suspended_at = now(), updated_at = now() where id = ${id}`);
    await audit(tx, adminActor(adminId), "store.suspend", "store", id, { reason: why });
    await notifyStore(tx, id, "store.suspended", { reason: why }, "/seller");
  });
  return detail(id);
}

export async function reinstate(adminId: string, id: string) {
  await db.transaction(async (tx) => {
    const s = await lockStore(tx, id);
    if (s.status === "active") throw new DomainError("not_suspended", 409);
    await tx.execute(sql`update stores set status = 'active', suspended_reason = null, suspended_at = null, updated_at = now() where id = ${id}`);
    await audit(tx, adminActor(adminId), "store.reinstate", "store", id);
    await notifyStore(tx, id, "store.reinstated", {}, "/seller");
  });
  return detail(id);
}

/** Records a transfer made outside the system; never more than the store's available balance. */
export async function recordPayout(adminId: string, storeId: string, body: PayoutBody): Promise<PayoutDto> {
  const id = await db.transaction(async (tx) => {
    await lockStore(tx, storeId); // serialises payouts for one store, so two cannot both pass the balance check
    const { available } = await ledger.balances(tx, storeId);
    if (body.amount > available) throw new DomainError("insufficient_available", 409);
    const reference = body.reference.trim();
    const note = body.note?.trim() || null;
    const [p] = await rows<{ id: string }>(sql`
      insert into seller_payouts (store_id, amount, reference, note, created_by)
      values (${storeId}, ${body.amount}, ${reference}, ${note}, ${adminId}) returning id`, tx);
    await ledger.recordPayout(tx, { storeId, payoutId: p!.id, amount: body.amount });
    await audit(tx, adminActor(adminId), "payout.record", "store", storeId, { payoutId: p!.id, amount: body.amount, reference });
    await notifyStore(tx, storeId, "payout.recorded", { amount: body.amount, reference }, "/seller/finance");
    return p!.id;
  });
  const [row] = await rows<PayoutRow>(sql`${PAYOUT_SELECT} where p.id = ${id}`);
  return toPayout(row!);
}

export async function payouts(query: { store?: string; page?: number }): Promise<PayoutList> {
  const where = query.store ? sql`where p.store_id = ${query.store}` : sql``;
  const pg = await paginate(sql`from seller_payouts p ${where}`, query.page);
  const list = await rows<PayoutRow>(sql`${PAYOUT_SELECT} ${where} order by p.created_at desc, p.id limit ${pg.limit} offset ${pg.offset}`);
  return { items: list.map(toPayout), page: pg.page, pageCount: pg.pageCount, total: pg.total };
}
