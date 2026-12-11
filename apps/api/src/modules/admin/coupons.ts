/**
 * Store coupon oversight (Phase 7B, ADR-053): an admin sees every store's coupons and can
 * switch one off with a reason. The store is told and cannot switch it back on.
 */
import { sql } from "drizzle-orm";
import type { AdminCoupon, AdminCouponList, AdminCouponState } from "@repo/contracts";
import { db } from "@repo/db";
import { audit } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { rows } from "../cart/queries";
import { notifyStore } from "../notifications/notify";
import { adminActor, iso, like, money, paginate } from "./common";

const STATE = sql`case when c.disabled_at is not null then 'disabled' when not c.is_active then 'off'
  when c.ends_at <= now() then 'expired' when c.starts_at > now() then 'scheduled' else 'live' end`;

type Row = {
  id: string; code: string; storeId: string; storeName: string; kind: "percent" | "amount"; percentOff: number | null; amountOff: number | null;
  minSpend: number; startsAt: Date; endsAt: Date; usedCount: number; usageLimit: number | null; state: AdminCouponState; disabledReason: string | null;
};

const SELECT = sql`select c.id, c.code, s.id as "storeId", s.name as "storeName", c.kind, c.percent_off as "percentOff", c.amount_off as "amountOff",
  c.min_spend_amount as "minSpend", c.starts_at as "startsAt", c.ends_at as "endsAt", c.used_count as "usedCount", c.usage_limit as "usageLimit",
  ${STATE} as state, c.disabled_reason as "disabledReason"`;

const toCoupon = (r: Row): AdminCoupon => ({
  id: r.id,
  code: r.code,
  store: { id: r.storeId, name: r.storeName },
  kind: r.kind,
  percentOff: r.percentOff,
  amountOff: r.amountOff === null ? null : money(r.amountOff),
  minSpend: money(r.minSpend),
  startsAt: iso(r.startsAt)!,
  endsAt: iso(r.endsAt)!,
  usedCount: r.usedCount,
  usageLimit: r.usageLimit,
  state: r.state,
  disabledReason: r.disabledReason,
});

export async function list(query: { state?: AdminCouponState; q?: string; page?: number }): Promise<AdminCouponList> {
  const term = like(query.q);
  const from = sql`from coupons c join stores s on s.id = c.store_id where true
    ${query.state ? sql`and ${STATE} = ${query.state}` : sql``}
    ${term ? sql`and (c.code ilike ${term} or s.name ilike ${term})` : sql``}`;
  const pg = await paginate(from, query.page);
  const items = await rows<Row>(sql`${SELECT} ${from} order by c.created_at desc, c.id limit ${pg.limit} offset ${pg.offset}`);
  return { items: items.map(toCoupon), page: pg.page, pageCount: pg.pageCount, total: pg.total };
}

export function disable(adminId: string, id: string, reason: string) {
  return db.transaction(async (tx) => {
    const [c] = await rows<{ code: string; storeId: string; disabledAt: Date | null }>(
      sql`select code, store_id as "storeId", disabled_at as "disabledAt" from coupons where id = ${id} for update`,
      tx,
    );
    if (!c) throw new DomainError("not_found", 404);
    if (c.disabledAt) throw new DomainError("already_disabled", 409);
    const why = reason.trim();
    await tx.execute(sql`update coupons set is_active = false, disabled_reason = ${why}, disabled_at = now(), disabled_by = ${adminId}, updated_at = now() where id = ${id}`);
    await audit(tx, adminActor(adminId), "coupon.disable", "coupon", id, { code: c.code, reason: why });
    await notifyStore(tx, c.storeId, "coupon.disabled", { code: c.code, reason: why }, "/seller/coupons");
    const [row] = await rows<Row>(sql`${SELECT} from coupons c join stores s on s.id = c.store_id where c.id = ${id}`, tx);
    return toCoupon(row!);
  });
}
