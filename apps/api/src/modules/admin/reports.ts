/**
 * CSV reports (Phase 7B, ADR-054). Days are Bangkok calendar days, inclusive, at most 366
 * of them. Money is in baht with two decimals. The file is built in memory; a range with more
 * than MAX_REPORT_ROWS rows is refused so one request cannot hold the server for long.
 * Every export is audited.
 */
import { type SQL, sql } from "drizzle-orm";
import { MAX_REPORT_DAYS, type ReportKind, toCsv } from "@repo/contracts";
import { db } from "@repo/db";
import { audit } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { rows } from "../cart/queries";
import { adminActor } from "./common";

export const MAX_REPORT_ROWS = 50_000;
const TZ = "Asia/Bangkok";

/** Satang → "1234.50". */
export const baht = (satang: number) => (satang / 100).toFixed(2);
const at = (d: Date | string | null) => (d ? new Date(d).toISOString() : "");

/** Checks the range and returns how many days it spans (inclusive). */
export function checkRange(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b) || new Date(a).toISOString().slice(0, 10) !== from || new Date(b).toISOString().slice(0, 10) !== to) {
    throw new DomainError("bad_date", 422);
  }
  if (b < a) throw new DomainError("bad_range", 422);
  const days = (b - a) / 86_400_000 + 1;
  if (days > MAX_REPORT_DAYS) throw new DomainError("range_too_long", 422);
  return days;
}

/** `col` falls on one of the Bangkok days from..to. */
const within = (col: SQL, from: string, to: string) =>
  sql`${col} >= (${from}::date)::timestamp at time zone ${TZ} and ${col} < (${to}::date + 1)::timestamp at time zone ${TZ}`;

type Report = { header: string[]; query: (from: string, to: string) => SQL; row: (r: Record<string, unknown>) => (string | number)[] };

const n = (v: unknown) => Number(v ?? 0);
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

const REPORTS: Record<ReportKind, Report> = {
  orders: {
    header: ["order_number", "created_at", "status", "customer_email", "stores", "subtotal", "discount", "shipping", "vat", "total", "commission", "paid_at", "cancelled_at"],
    query: (from, to) => sql`
      select o.number, o.created_at, o.status, u.email, count(so.id)::int as stores, o.subtotal_amount, o.discount_amount, o.shipping_amount,
        o.vat_amount, o.total_amount, coalesce(sum(so.commission_amount), 0)::int as commission, o.paid_at, o.cancelled_at
      from orders o join "user" u on u.id = o.user_id left join seller_orders so on so.order_id = o.id
      where ${within(sql`o.created_at`, from, to)} group by o.id, u.email order by o.created_at, o.id`,
    row: (r) => [s(r.number), at(r.created_at as Date), s(r.status), s(r.email), n(r.stores), baht(n(r.subtotal_amount)), baht(n(r.discount_amount)),
      baht(n(r.shipping_amount)), baht(n(r.vat_amount)), baht(n(r.total_amount)), baht(n(r.commission)), at(r.paid_at as Date), at(r.cancelled_at as Date)],
  },
  payments: {
    header: ["payment_ref", "order_number", "created_at", "provider", "status", "amount", "succeeded_at"],
    query: (from, to) => sql`
      select p.provider_ref, o.number, p.created_at, p.provider, p.status, p.amount, p.succeeded_at
      from payments p join orders o on o.id = p.order_id where ${within(sql`p.created_at`, from, to)} order by p.created_at, p.id`,
    row: (r) => [s(r.provider_ref), s(r.number), at(r.created_at as Date), s(r.provider), s(r.status), baht(n(r.amount)), at(r.succeeded_at as Date)],
  },
  refunds: {
    header: ["refund_id", "order_number", "store", "created_at", "status", "amount", "reason", "provider_ref"],
    query: (from, to) => sql`
      select r.id, o.number, so.store_name, r.created_at, r.status, r.amount, r.reason, r.provider_ref
      from refunds r join payments p on p.id = r.payment_id join orders o on o.id = p.order_id left join seller_orders so on so.id = r.seller_order_id
      where ${within(sql`r.created_at`, from, to)} order by r.created_at, r.id`,
    row: (r) => [s(r.id), s(r.number), s(r.store_name), at(r.created_at as Date), s(r.status), baht(n(r.amount)), s(r.reason), s(r.provider_ref)],
  },
  "store-balances": {
    header: ["store", "store_slug", "sales", "commission", "refunds", "commission_back", "payouts", "net_in_range", "pending_now", "available_now"],
    query: (from, to) => {
      const inRange = within(sql`e.created_at`, from, to);
      return sql`
        select s.name, s.slug,
          coalesce(sum(e.amount) filter (where e.type = 'sale' and ${inRange}), 0)::int as sales,
          coalesce(-sum(e.amount) filter (where e.type = 'commission' and ${inRange}), 0)::int as commission,
          coalesce(-sum(e.amount) filter (where e.type = 'refund' and ${inRange}), 0)::int as refunds,
          coalesce(sum(e.amount) filter (where e.type = 'commission_reversal' and ${inRange}), 0)::int as back,
          coalesce(-sum(e.amount) filter (where e.type = 'payout' and ${inRange}), 0)::int as payouts,
          coalesce(sum(e.amount) filter (where e.bucket = 'pending'), 0)::int as pending,
          coalesce(sum(e.amount) filter (where e.bucket = 'available'), 0)::int as available
        from stores s left join seller_ledger_entries e on e.store_id = s.id
        group by s.id having count(e.id) > 0 order by s.name, s.id`;
    },
    row: (r) => [s(r.name), s(r.slug), baht(n(r.sales)), baht(n(r.commission)), baht(n(r.refunds)), baht(n(r.back)), baht(n(r.payouts)),
      baht(n(r.sales) - n(r.commission) - n(r.refunds) + n(r.back)), baht(n(r.pending)), baht(n(r.available))],
  },
  "inventory-movements": {
    header: ["created_at", "store", "sku", "product", "reason", "delta_on_hand", "delta_reserved", "order_number", "note"],
    query: (from, to) => sql`
      select m.created_at, s.name as store, v.sku, p.title, m.reason, m.delta_on_hand, m.delta_reserved, o.number, m.note
      from inventory_movements m join product_variants v on v.id = m.variant_id join products p on p.id = v.product_id
        join stores s on s.id = p.store_id left join orders o on o.id = m.order_id
      where ${within(sql`m.created_at`, from, to)} order by m.created_at, m.id`,
    row: (r) => [at(r.created_at as Date), s(r.store), s(r.sku), s(r.title), s(r.reason), n(r.delta_on_hand), n(r.delta_reserved), s(r.number), s(r.note)],
  },
  audit: {
    header: ["created_at", "actor_type", "actor_email", "action", "entity", "entity_id", "data"],
    query: (from, to) => sql`
      select a.created_at, a.actor_type, u.email, a.action, a.entity, a.entity_id, a.data
      from audit_logs a left join "user" u on u.id = a.actor_id where ${within(sql`a.created_at`, from, to)} order by a.created_at, a.id`,
    row: (r) => [at(r.created_at as Date), s(r.actor_type), s(r.email), s(r.action), s(r.entity), s(r.entity_id), JSON.stringify(r.data ?? {})],
  },
};

/** Builds the CSV and audits the export; returns the body and a file name. */
export async function exportCsv(adminId: string, kind: ReportKind, from: string, to: string) {
  checkRange(from, to);
  const report = REPORTS[kind];
  const list = await rows<Record<string, unknown>>(sql`${report.query(from, to)} limit ${MAX_REPORT_ROWS + 1}`);
  if (list.length > MAX_REPORT_ROWS) throw new DomainError("too_many_rows", 422);
  await audit(db, adminActor(adminId), "report.export", "report", kind, { from, to, rows: list.length });
  return { csv: toCsv([report.header, ...list.map(report.row)]), filename: `markethub-${kind}-${from}_${to}.csv` };
}
