/**
 * The admin overview: money and counts for the last N Bangkok calendar days (today included),
 * straight from the database, plus the work waiting for an admin.
 */
import { sql } from "drizzle-orm";
import type { Dashboard } from "@repo/contracts";
import { rows } from "../cart/queries";
import { money } from "./common";
import { STALE } from "./orders";
import { failedTotal } from "./queues";

const TZ = "Asia/Bangkok";

/** The first Bangkok day of a range of `days` days ending today, as "YYYY-MM-DD". */
export function rangeStart(days: number, now = new Date()): string {
  const bangkok = new Date(now.getTime() + 7 * 3600_000);
  bangkok.setUTCDate(bangkok.getUTCDate() - (days - 1));
  return bangkok.toISOString().slice(0, 10);
}

export async function dashboard(days: number): Promise<Dashboard> {
  const start = rangeStart(days);
  // Midnight in Bangkok at the start of the range, as a timestamptz
  const since = sql`(${start}::date::timestamp at time zone ${TZ})`;
  const [k] = await rows<{ paid: number; orders: number; refunds: number; customers: number; products: number; commission: number }>(sql`
    select
      (select coalesce(sum(total_amount), 0) from orders where paid_at >= ${since})::int as paid,
      (select count(*) from orders where paid_at >= ${since})::int as orders,
      (select coalesce(sum(amount), 0) from refunds where status = 'succeeded' and created_at >= ${since})::int as refunds,
      (select count(*) from "user" where created_at >= ${since} and coalesce(role, 'customer') = 'customer')::int as customers,
      (select count(*) from products p join stores s on s.id = p.store_id where p.status = 'active' and p.deleted_at is null and s.status = 'active')::int as products,
      (select coalesce(-sum(amount), 0) from seller_ledger_entries where type in ('commission', 'commission_reversal') and created_at >= ${since})::int as commission`);
  const daily = await rows<{ date: string; sales: number; orders: number }>(sql`
    select to_char(d, 'YYYY-MM-DD') as date,
      coalesce(sum(o.total_amount), 0)::int as sales, count(o.id)::int as orders
    from generate_series(${start}::date, (now() at time zone ${TZ})::date, interval '1 day') d
      left join orders o on o.paid_at is not null and (o.paid_at at time zone ${TZ})::date = d::date
    group by d order by d`);
  const [t] = await rows<{ applications: number; products: number; returns: number }>(sql`
    select (select count(*) from seller_applications where status = 'pending')::int as applications,
      (select count(*) from products where status = 'pending_review' and deleted_at is null)::int as products,
      (select count(*) from returns r where ${STALE})::int as returns`);
  return {
    days,
    netSales: money(k!.paid - k!.refunds),
    paidOrders: k!.orders,
    newCustomers: k!.customers,
    activeProducts: k!.products,
    commission: money(k!.commission),
    daily,
    todo: { applications: t!.applications, productsToReview: t!.products, staleReturns: t!.returns, failedJobs: await failedTotal().catch(() => 0) },
  };
}
