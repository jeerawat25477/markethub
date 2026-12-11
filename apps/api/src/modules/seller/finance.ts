/**
 * The store's money (ADR-041): two buckets in an append-only ledger. "pending" waits for the
 * return window; "available" is ready to be paid out by an admin outside the system (Phase 7).
 * Months are Bangkok calendar months.
 */
import { sql } from "drizzle-orm";
import { type FinanceSummary, type LedgerEntryList, toCsv } from "@repo/contracts";
import { db, settings } from "@repo/db";
import { env } from "../../env";
import { rows } from "../cart/queries";

const PAGE = 30;
const money = (amount: number) => ({ amount, currency: "THB" as const });
const TZ = "Asia/Bangkok";

/** "2026-12" for now in Bangkok, or the month asked for. */
export function monthOf(month?: string) {
  if (month) return month;
  const d = new Date(Date.now() + 7 * 3600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
const inMonth = (month: string, col = sql`e.created_at`) =>
  sql`(${col} at time zone ${TZ}) >= ${`${month}-01`}::date and (${col} at time zone ${TZ}) < (${`${month}-01`}::date + interval '1 month')`;

export async function summary(storeId: string, month?: string): Promise<FinanceSummary> {
  const m = monthOf(month);
  const [s] = await rows<{ pending: number; available: number; sales: number; commission: number; refunds: number; back: number }>(sql`
    select coalesce(sum(amount) filter (where bucket = 'pending'), 0)::int as pending,
      coalesce(sum(amount) filter (where bucket = 'available'), 0)::int as available,
      coalesce(sum(amount) filter (where type = 'sale' and ${inMonth(m)}), 0)::int as sales,
      coalesce(-sum(amount) filter (where type = 'commission' and ${inMonth(m)}), 0)::int as commission,
      coalesce(-sum(amount) filter (where type = 'refund' and ${inMonth(m)}), 0)::int as refunds,
      coalesce(sum(amount) filter (where type = 'commission_reversal' and ${inMonth(m)}), 0)::int as back
    from seller_ledger_entries e where e.store_id = ${storeId}`);
  return {
    pending: money(s!.pending),
    available: money(s!.available),
    month: m,
    sales: money(s!.sales),
    commission: money(s!.commission),
    refunds: money(s!.refunds),
    commissionBack: money(s!.back),
    net: money(s!.sales - s!.commission - s!.refunds + s!.back),
    commissionRate: (await settings.commissionBps(db, env.COMMISSION_RATE_BPS)) / 100,
  };
}

export async function entries(storeId: string, month: string | undefined, page: number): Promise<LedgerEntryList> {
  const m = monthOf(month);
  const where = sql`e.store_id = ${storeId} and ${inMonth(m)}`;
  const [c] = await rows<{ n: number }>(sql`select count(*)::int as n from seller_ledger_entries e where ${where}`);
  const list = await rows<{
    id: string;
    type: LedgerEntryList["items"][number]["type"];
    bucket: "pending" | "available";
    amount: number;
    orderNumber: string | null;
    sellerOrderId: string | null;
    createdAt: Date;
  }>(sql`
    select e.id, e.type, e.bucket, e.amount, o.number as "orderNumber", e.seller_order_id as "sellerOrderId", e.created_at as "createdAt"
    from seller_ledger_entries e left join seller_orders so on so.id = e.seller_order_id left join orders o on o.id = so.order_id
    where ${where} order by e.created_at desc, e.id limit ${PAGE} offset ${(page - 1) * PAGE}`);
  return {
    items: list.map((e) => ({ ...e, amount: money(e.amount), createdAt: new Date(e.createdAt).toISOString() })),
    page,
    pageCount: Math.max(1, Math.ceil(c!.n / PAGE)),
  };
}

/** Reconciliation per store part with ledger activity in the month, amounts in baht. */
export async function reportCsv(storeId: string, month?: string) {
  const m = monthOf(month);
  const list = await rows<{
    number: string;
    status: string;
    sale: number;
    commission: number;
    refunds: number;
    back: number;
    pending: number;
    available: number;
    releasedAt: Date | null;
  }>(sql`
    select o.number, so.fulfillment_status as status,
      coalesce(sum(e.amount) filter (where e.type = 'sale'), 0)::int as sale,
      coalesce(-sum(e.amount) filter (where e.type = 'commission'), 0)::int as commission,
      coalesce(-sum(e.amount) filter (where e.type = 'refund'), 0)::int as refunds,
      coalesce(sum(e.amount) filter (where e.type = 'commission_reversal'), 0)::int as back,
      coalesce(sum(e.amount) filter (where e.bucket = 'pending'), 0)::int as pending,
      coalesce(sum(e.amount) filter (where e.bucket = 'available'), 0)::int as available,
      so.released_at as "releasedAt"
    from seller_ledger_entries e join seller_orders so on so.id = e.seller_order_id join orders o on o.id = so.order_id
    where e.store_id = ${storeId}
      and e.seller_order_id in (select seller_order_id from seller_ledger_entries e where e.store_id = ${storeId} and ${inMonth(m)})
    group by o.number, so.fulfillment_status, so.released_at, o.created_at order by o.created_at`);
  const baht = (n: number) => (n / 100).toFixed(2);
  return toCsv([
    ["order_number", "fulfillment", "sales", "commission", "refunds", "commission_back", "net", "pending", "available", "released_at"],
    ...list.map((r) => [
      r.number,
      r.status,
      baht(r.sale),
      baht(r.commission),
      baht(r.refunds),
      baht(r.back),
      baht(r.sale - r.commission - r.refunds + r.back),
      baht(r.pending),
      baht(r.available),
      r.releasedAt ? new Date(r.releasedAt).toISOString() : "",
    ]),
  ]);
}
