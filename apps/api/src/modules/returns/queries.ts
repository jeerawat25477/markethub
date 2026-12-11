/** Reading returns for the buyer's order page, the buyer's list and the store's list. */
import { type SQL, sql } from "drizzle-orm";
import type { ReturnDto } from "@repo/contracts";
import { db } from "@repo/db";
import { type Executor, rows } from "../cart/queries";

const money = (amount: number) => ({ amount, currency: "THB" as const });
const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);

export type ReturnRow = ReturnDto & { sellerOrderId: string; orderId: string; orderNumber: string; storeName: string; buyerName: string };

/** Returns matching `where` (over `r` returns, `so` seller_orders, `o` orders), newest first. */
export async function loadReturns(ex: Executor, where: SQL, page?: { limit: number; offset: number }): Promise<ReturnRow[]> {
  const list = await rows<{
    id: string;
    status: ReturnDto["status"];
    reason: ReturnDto["reason"];
    note: string;
    rejectReason: string | null;
    refundAmount: number;
    returnCarrier: ReturnDto["returnCarrier"];
    returnTracking: string | null;
    restocked: boolean | null;
    createdAt: Date;
    approvedAt: Date | null;
    shippedBackAt: Date | null;
    receivedAt: Date | null;
    closedAt: Date | null;
    sellerOrderId: string;
    orderId: string;
    orderNumber: string;
    storeName: string;
    buyerName: string;
  }>(
    sql`select r.id, r.status, r.reason, r.note, r.reject_reason as "rejectReason", r.refund_amount as "refundAmount",
          r.return_carrier as "returnCarrier", r.return_tracking as "returnTracking", r.restocked, r.created_at as "createdAt",
          r.approved_at as "approvedAt", r.shipped_back_at as "shippedBackAt", r.received_at as "receivedAt", r.closed_at as "closedAt",
          so.id as "sellerOrderId", o.id as "orderId", o.number as "orderNumber", so.store_name as "storeName", u.name as "buyerName"
        from returns r join seller_orders so on so.id = r.seller_order_id join orders o on o.id = r.order_id join "user" u on u.id = r.user_id
        where ${where} order by r.created_at desc
        ${page ? sql`limit ${page.limit} offset ${page.offset}` : sql``}`,
    ex,
  );
  if (!list.length) return [];
  const items = await rows<{ returnId: string; orderItemId: string; title: string; sku: string; quantity: number; amount: number }>(
    sql`select ri.return_id as "returnId", ri.order_item_id as "orderItemId", oi.product_title as title, oi.sku, ri.quantity, ri.amount
        from return_items ri join order_items oi on oi.id = ri.order_item_id
        where ri.return_id in ${sql`(${sql.join(list.map((r) => sql`${r.id}`), sql`, `)})`} order by oi.created_at`,
    ex,
  );
  return list.map((r) => ({
    id: r.id,
    status: r.status,
    reason: r.reason,
    note: r.note,
    rejectReason: r.rejectReason,
    refund: money(r.refundAmount),
    returnCarrier: r.returnCarrier,
    returnTracking: r.returnTracking,
    restocked: r.restocked,
    items: items.filter((i) => i.returnId === r.id).map((i) => ({ orderItemId: i.orderItemId, title: i.title, sku: i.sku, quantity: i.quantity, amount: money(i.amount) })),
    createdAt: iso(r.createdAt)!,
    approvedAt: iso(r.approvedAt),
    shippedBackAt: iso(r.shippedBackAt),
    receivedAt: iso(r.receivedAt),
    closedAt: iso(r.closedAt),
    sellerOrderId: r.sellerOrderId,
    orderId: r.orderId,
    orderNumber: r.orderNumber,
    storeName: r.storeName,
    buyerName: r.buyerName,
  }));
}

/** Units of each line already in a return that was not rejected or withdrawn, and the money for them. */
export async function returnedSoFar(ex: Executor, sellerOrderId: string) {
  const list = await rows<{ orderItemId: string; quantity: number; amount: number }>(
    sql`select ri.order_item_id as "orderItemId", sum(ri.quantity)::int as quantity, sum(ri.amount)::int as amount
        from return_items ri join returns r on r.id = ri.return_id
        where r.seller_order_id = ${sellerOrderId} and r.status not in ('rejected', 'cancelled')
        group by ri.order_item_id`,
    ex,
  );
  return new Map(list.map((l) => [l.orderItemId, { quantity: l.quantity, amount: l.amount }]));
}

export const stripRow = ({ sellerOrderId: _s, orderId: _o, orderNumber: _n, storeName: _st, buyerName: _b, ...dto }: ReturnRow): ReturnDto => dto;

const SELLER_PAGE = 20;
const SELLER_TAB = {
  requested: sql`r.status = 'requested'`,
  approved: sql`r.status = 'approved'`,
  shipped_back: sql`r.status in ('shipped_back', 'received')`,
  closed: sql`r.status in ('rejected', 'cancelled', 'refunded')`,
  all: sql`true`,
} as const;

export async function listMine(userId: string) {
  const list = await loadReturns(db, sql`r.user_id = ${userId}`, { limit: 100, offset: 0 });
  return { items: list.map(({ sellerOrderId: _s, buyerName: _b, ...r }) => r) };
}

export async function listForStore(storeId: string, tab: keyof typeof SELLER_TAB, page: number) {
  const where = sql`so.store_id = ${storeId} and ${SELLER_TAB[tab]}`;
  const [c] = await rows<{ total: number; requested: number; shipped_back: number }>(sql`
    select count(*) filter (where ${SELLER_TAB[tab]})::int as total,
           count(*) filter (where r.status = 'requested')::int as requested,
           count(*) filter (where r.status = 'shipped_back')::int as shipped_back
    from returns r join seller_orders so on so.id = r.seller_order_id where so.store_id = ${storeId}`);
  const list = await loadReturns(db, where, { limit: SELLER_PAGE, offset: (page - 1) * SELLER_PAGE });
  return {
    items: list.map(({ orderId: _o, storeName: _s, ...r }) => r),
    page,
    pageCount: Math.max(1, Math.ceil(c!.total / SELLER_PAGE)),
    counts: { requested: c!.requested, shipped_back: c!.shipped_back },
  };
}

export async function getForStore(storeId: string, id: string) {
  const [r] = await loadReturns(db, sql`r.id = ${id} and so.store_id = ${storeId}`);
  if (!r) return null;
  const { orderId: _o, storeName: _s, ...dto } = r;
  return dto;
}
