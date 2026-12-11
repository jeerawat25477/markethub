/**
 * Flash deals (Phase 7B, ADR-052): an admin sets a deal price and a time window on one
 * variant. The catalog, cart and checkout already price a variant at its running deal.
 * Windows on the same variant never overlap (checked under a lock on the variant row).
 * A deal can be edited or deleted only before it starts; a running deal can be ended now.
 */
import { sql } from "drizzle-orm";
import type { AdminFlashDeal, AdminFlashDealList, CreateFlashDealBody, FlashDealStatus, UpdateFlashDealBody } from "@repo/contracts";
import { db } from "@repo/db";
import { audit } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { type Executor, rows } from "../cart/queries";
import { notifyStore } from "../notifications/notify";
import { adminActor, iso, like, money, paginate } from "./common";

/** The longest a single deal may run. */
export const MAX_DEAL_DAYS = 31;

/** Window rules shared by create and edit; `now` is passed in so tests can pin it. */
export function checkDealWindow(startsAt: Date, endsAt: Date, now = new Date()) {
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) throw new DomainError("bad_window", 422);
  if (endsAt <= now) throw new DomainError("in_past", 422);
  if (endsAt.getTime() - startsAt.getTime() > MAX_DEAL_DAYS * 86_400_000) throw new DomainError("too_long", 422);
}

/** True when [aStart, aEnd) and [bStart, bEnd) share any moment. */
export const overlaps = (aStart: Date, aEnd: Date, bStart: Date, bEnd: Date) => aStart < bEnd && bStart < aEnd;

type Row = {
  id: string; sku: string; options: Record<string, string>; productId: string; title: string; slug: string; storeId: string; storeName: string;
  price: number; dealAmount: number; startsAt: Date; endsAt: Date; status: FlashDealStatus; createdBy: string | null;
};

const SELECT = sql`
  select f.id, v.sku, v.options, p.id as "productId", p.title, p.slug, s.id as "storeId", s.name as "storeName",
    v.price_amount as price, f.deal_amount as "dealAmount", f.starts_at as "startsAt", f.ends_at as "endsAt",
    case when f.starts_at > now() then 'upcoming' when f.ends_at > now() then 'running' else 'ended' end as status,
    u.name as "createdBy"`;
const FROM = sql`from flash_deals f join product_variants v on v.id = f.variant_id join products p on p.id = v.product_id
  join stores s on s.id = p.store_id left join "user" u on u.id = f.created_by`;

const toDeal = (r: Row): AdminFlashDeal => ({
  id: r.id,
  sku: r.sku,
  options: r.options,
  product: { id: r.productId, title: r.title, slug: r.slug },
  store: { id: r.storeId, name: r.storeName },
  price: money(r.price),
  dealPrice: money(r.dealAmount),
  startsAt: iso(r.startsAt)!,
  endsAt: iso(r.endsAt)!,
  status: r.status,
  createdBy: r.createdBy,
});

const STATUS_WHERE: Record<FlashDealStatus, ReturnType<typeof sql>> = {
  upcoming: sql`f.starts_at > now()`,
  running: sql`f.starts_at <= now() and f.ends_at > now()`,
  ended: sql`f.ends_at <= now()`,
};

export async function list(query: { status?: FlashDealStatus; q?: string; page?: number }): Promise<AdminFlashDealList> {
  const status = query.status ?? "running";
  const term = like(query.q);
  const from = sql`${FROM} where ${STATUS_WHERE[status]}
    ${term ? sql`and (v.sku ilike ${term} or p.title ilike ${term} or s.name ilike ${term})` : sql``}`;
  const pg = await paginate(from, query.page);
  const order = status === "ended" ? sql`f.ends_at desc` : sql`f.starts_at asc`;
  const items = await rows<Row>(sql`${SELECT} ${from} order by ${order}, f.id limit ${pg.limit} offset ${pg.offset}`);
  return { items: items.map(toDeal), page: pg.page, pageCount: pg.pageCount, total: pg.total };
}

async function deal(id: string, ex: Executor, lock = false) {
  const [r] = await rows<Row & { variantId: string }>(sql`${SELECT}, f.variant_id as "variantId" ${FROM} where f.id = ${id} ${lock ? sql`for update of f` : sql``}`, ex);
  if (!r) throw new DomainError("not_found", 404);
  return r;
}

/** Locks the variant, then checks it is on sale, the price is a real discount and no other deal overlaps. */
async function checkVariant(variantId: string, dealAmount: number, startsAt: Date, endsAt: Date, exceptId: string | null, tx: Executor) {
  const [v] = await rows<{ price: number; live: boolean }>(sql`
    select v.price_amount as price, (v.is_active and p.status = 'active' and p.deleted_at is null and s.status = 'active') as live
    from product_variants v join products p on p.id = v.product_id join stores s on s.id = p.store_id
    where v.id = ${variantId} for update of v`, tx);
  if (!v) throw new DomainError("not_found", 404);
  if (!v.live) throw new DomainError("not_on_sale", 409);
  if (dealAmount >= v.price) throw new DomainError("not_a_discount", 422);
  const [clash] = await rows<{ id: string }>(sql`
    select id from flash_deals where variant_id = ${variantId} and starts_at < ${endsAt.toISOString()} and ends_at > ${startsAt.toISOString()}
    ${exceptId ? sql`and id <> ${exceptId}` : sql``} limit 1`, tx);
  if (clash) throw new DomainError("overlap", 409);
}

export function create(adminId: string, body: CreateFlashDealBody) {
  const startsAt = new Date(body.startsAt);
  const endsAt = new Date(body.endsAt);
  checkDealWindow(startsAt, endsAt);
  return db.transaction(async (tx) => {
    const [v] = await rows<{ id: string; storeId: string; title: string }>(sql`
      select v.id, p.store_id as "storeId", p.title from product_variants v join products p on p.id = v.product_id
      where v.sku = ${body.sku.trim()}`, tx);
    if (!v) throw new DomainError("not_found", 404);
    await checkVariant(v.id, body.dealAmount, startsAt, endsAt, null, tx);
    const [f] = await rows<{ id: string }>(sql`
      insert into flash_deals (variant_id, deal_amount, starts_at, ends_at, created_by)
      values (${v.id}, ${body.dealAmount}, ${startsAt.toISOString()}, ${endsAt.toISOString()}, ${adminId}) returning id`, tx);
    await audit(tx, adminActor(adminId), "flash_deal.create", "flash_deal", f!.id, { sku: body.sku, dealAmount: body.dealAmount, startsAt: body.startsAt, endsAt: body.endsAt });
    await notifyStore(tx, v.storeId, "flash_deal.scheduled", { title: v.title, sku: body.sku.trim(), dealAmount: body.dealAmount, startsAt: startsAt.toISOString() }, "/seller/products");
    return toDeal(await deal(f!.id, tx));
  });
}

export function update(adminId: string, id: string, body: UpdateFlashDealBody) {
  return db.transaction(async (tx) => {
    const before = await deal(id, tx, true);
    if (before.status !== "upcoming") throw new DomainError("already_started", 409);
    const startsAt = new Date(body.startsAt ?? before.startsAt);
    const endsAt = new Date(body.endsAt ?? before.endsAt);
    const dealAmount = body.dealAmount ?? before.dealAmount;
    checkDealWindow(startsAt, endsAt);
    await checkVariant(before.variantId, dealAmount, startsAt, endsAt, id, tx);
    await tx.execute(sql`update flash_deals set deal_amount = ${dealAmount}, starts_at = ${startsAt.toISOString()}, ends_at = ${endsAt.toISOString()} where id = ${id}`);
    await audit(tx, adminActor(adminId), "flash_deal.update", "flash_deal", id, { changes: body });
    return toDeal(await deal(id, tx));
  });
}

export function remove(adminId: string, id: string) {
  return db.transaction(async (tx) => {
    const d = await deal(id, tx, true);
    if (d.status !== "upcoming") throw new DomainError("already_started", 409);
    await tx.execute(sql`delete from flash_deals where id = ${id}`);
    await audit(tx, adminActor(adminId), "flash_deal.delete", "flash_deal", id, { sku: d.sku });
  });
}

/** Ends a running deal now; prices go back to normal on the next read. */
export function end(adminId: string, id: string) {
  return db.transaction(async (tx) => {
    const d = await deal(id, tx, true);
    if (d.status !== "running") throw new DomainError("not_running", 409);
    // starts_at < now() = ends_at keeps the window check (ends_at > starts_at) true
    await tx.execute(sql`update flash_deals set ends_at = greatest(now(), starts_at + interval '1 millisecond') where id = ${id}`);
    await audit(tx, adminActor(adminId), "flash_deal.end", "flash_deal", id, { sku: d.sku });
    return toDeal(await deal(id, tx));
  });
}
