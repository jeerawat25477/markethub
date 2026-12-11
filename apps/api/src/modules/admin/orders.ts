/**
 * Read-only views of orders, payments, refunds and stock for admins, plus acting on returns
 * a store left waiting (ADR-048). Money moves only through the existing order/return code.
 */
import { sql } from "drizzle-orm";
import {
  type AdminMovementList,
  type AdminOrderDetail,
  type AdminOrderList,
  type AdminPaymentList,
  type AdminRefundList,
  type AdminReservationList,
  type AdminReturnList,
  RETURN_ANSWER_DAYS,
  RETURN_RECEIVE_DAYS,
} from "@repo/contracts";
import { db } from "@repo/db";
import { DomainError } from "../../lib/errors";
import { rows } from "../cart/queries";
import * as returnActions from "../returns/actions";
import { auditFor } from "./audit";
import { adminActor, iso, like, money, paginate } from "./common";

type OrderStatus = AdminOrderList["items"][number]["status"];
type PaymentStatus = AdminPaymentList["items"][number]["status"];
type FulfillmentStatus = AdminOrderDetail["sellerOrders"][number]["status"];
type ReturnStatus = AdminReturnList["items"][number]["status"];

/** The order's latest payment attempt (a failed attempt can be followed by another). */
const LATEST_PAYMENT = sql`left join lateral (select * from payments p where p.order_id = o.id order by p.created_at desc limit 1) pay on true`;
const REFUNDED = sql`coalesce((select sum(r.amount) from refunds r where r.payment_id = pay.id and r.status = 'succeeded'), 0)::int`;

export async function listOrders(query: { status?: OrderStatus; q?: string; page?: number }): Promise<AdminOrderList> {
  const term = like(query.q);
  const where = sql`where true ${query.status ? sql`and o.status = ${query.status}` : sql``}
    ${term ? sql`and (o.number ilike ${term} or u.email ilike ${term} or u.name ilike ${term})` : sql``}`;
  const pg = await paginate(sql`from orders o join "user" u on u.id = o.user_id ${where}`, query.page);
  const list = await rows<{
    id: string; number: string; status: OrderStatus; paymentStatus: PaymentStatus | null; userId: string; name: string; email: string;
    total: number; refunded: number; stores: number; createdAt: Date;
  }>(sql`
    select o.id, o.number, o.status, pay.status as "paymentStatus", u.id as "userId", u.name, u.email, o.total_amount as total,
      ${REFUNDED} as refunded, (select count(*) from seller_orders so where so.order_id = o.id)::int as stores, o.created_at as "createdAt"
    from orders o join "user" u on u.id = o.user_id ${LATEST_PAYMENT}
    ${where} order by o.created_at desc, o.id limit ${pg.limit} offset ${pg.offset}`);
  return {
    items: list.map((r) => ({
      id: r.id,
      number: r.number,
      status: r.status,
      paymentStatus: r.paymentStatus,
      customer: { id: r.userId, name: r.name, email: r.email },
      total: money(r.total),
      refunded: money(r.refunded),
      stores: r.stores,
      createdAt: iso(r.createdAt)!,
    })),
    page: pg.page,
    pageCount: pg.pageCount,
    total: pg.total,
  };
}

export async function orderDetail(id: string): Promise<AdminOrderDetail> {
  const [o] = await rows<{
    id: string; number: string; status: OrderStatus; cancelReason: string | null; userId: string; name: string; email: string;
    total: number; createdAt: Date; paidAt: Date | null; payId: string | null; provider: string | null; providerRef: string | null;
    payStatus: PaymentStatus | null; payAmount: number | null;
  }>(sql`
    select o.id, o.number, o.status, o.cancel_reason as "cancelReason", u.id as "userId", u.name, u.email, o.total_amount as total,
      o.created_at as "createdAt", o.paid_at as "paidAt", pay.id as "payId", pay.provider, pay.provider_ref as "providerRef",
      pay.status as "payStatus", pay.amount as "payAmount"
    from orders o join "user" u on u.id = o.user_id ${LATEST_PAYMENT} where o.id = ${id}`);
  if (!o) throw new DomainError("not_found", 404);

  const events = o.payId
    ? await rows<{ type: string; receivedAt: Date }>(sql`select type, received_at as "receivedAt" from payment_events where payment_id = ${o.payId} order by received_at`)
    : [];
  const refunds = await rows<{ id: string; amount: number; status: string; reason: string; store: string | null; createdAt: Date }>(sql`
    select r.id, r.amount, r.status, r.reason, s.name as store, r.created_at as "createdAt"
    from refunds r join payments p on p.id = r.payment_id
      left join seller_orders so on so.id = r.seller_order_id left join stores s on s.id = so.store_id
    where p.order_id = ${id} order by r.created_at`);
  const parts = await rows<{ id: string; storeId: string; storeName: string; status: FulfillmentStatus; total: number; commission: number }>(sql`
    select so.id, s.id as "storeId", s.name as "storeName", so.fulfillment_status as status, so.total_amount as total, so.commission_amount as commission
    from seller_orders so join stores s on s.id = so.store_id where so.order_id = ${id} order by s.name, so.id`);
  const ids = parts.map((p) => p.id);
  const inParts = ids.length ? sql`in (${sql.join(ids.map((x) => sql`${x}::uuid`), sql`, `)})` : sql`in (null::uuid)`;
  const items = await rows<{ soId: string; title: string; sku: string; quantity: number; unit: number }>(sql`
    select seller_order_id as "soId", product_title as title, sku, quantity, unit_amount as unit from order_items where seller_order_id ${inParts} order by created_at, id`);
  const shipments = await rows<{ soId: string; carrier: string; trackingNumber: string; status: string; shippedAt: Date }>(sql`
    select seller_order_id as "soId", carrier, tracking_number as "trackingNumber", status, shipped_at as "shippedAt" from shipments where seller_order_id ${inParts} order by shipped_at`);
  const rets = await rows<{ soId: string; id: string; status: ReturnStatus; createdAt: Date }>(sql`
    select seller_order_id as "soId", id, status, created_at as "createdAt" from returns where seller_order_id ${inParts} order by created_at`);
  const ledger = await rows<{ soId: string; type: string; bucket: string; amount: number; createdAt: Date }>(sql`
    select seller_order_id as "soId", type, bucket, amount, created_at as "createdAt" from seller_ledger_entries where seller_order_id ${inParts} order by created_at, id`);

  return {
    id: o.id,
    number: o.number,
    status: o.status,
    cancelReason: o.cancelReason,
    customer: { id: o.userId, name: o.name, email: o.email },
    total: money(o.total),
    createdAt: iso(o.createdAt)!,
    paidAt: iso(o.paidAt),
    payment: o.payId
      ? {
          id: o.payId,
          provider: o.provider!,
          providerRef: o.providerRef!,
          status: o.payStatus!,
          amount: money(o.payAmount!),
          events: events.map((e) => ({ type: e.type, receivedAt: iso(e.receivedAt)! })),
        }
      : null,
    refunds: refunds.map((r) => ({ ...r, amount: money(r.amount), createdAt: iso(r.createdAt)! })),
    sellerOrders: parts.map((p) => ({
      id: p.id,
      store: { id: p.storeId, name: p.storeName },
      status: p.status,
      total: money(p.total),
      commission: money(p.commission),
      items: items.filter((i) => i.soId === p.id).map((i) => ({ title: i.title, sku: i.sku, quantity: i.quantity, unitPrice: money(i.unit) })),
      shipments: shipments.filter((s) => s.soId === p.id).map((s) => ({ carrier: s.carrier, trackingNumber: s.trackingNumber, status: s.status, shippedAt: iso(s.shippedAt)! })),
      returns: rets.filter((r) => r.soId === p.id).map((r) => ({ id: r.id, status: r.status, createdAt: iso(r.createdAt)! })),
      ledger: ledger.filter((l) => l.soId === p.id).map((l) => ({ type: l.type, bucket: l.bucket, amount: money(l.amount), createdAt: iso(l.createdAt)! })),
    })),
    audit: await auditFor([
      { entity: "order", ids: [id] },
      { entity: "seller_order", ids },
      { entity: "return", ids: rets.map((r) => r.id) },
    ]),
  };
}

export async function listPayments(query: { status?: PaymentStatus; page?: number }): Promise<AdminPaymentList> {
  const where = query.status ? sql`where pay.status = ${query.status}` : sql``;
  const pg = await paginate(sql`from payments pay ${where}`, query.page);
  const list = await rows<{ id: string; orderId: string; number: string; provider: string; providerRef: string; status: PaymentStatus; amount: number; refunded: number; createdAt: Date }>(sql`
    select pay.id, o.id as "orderId", o.number, pay.provider, pay.provider_ref as "providerRef", pay.status, pay.amount, ${REFUNDED} as refunded, pay.created_at as "createdAt"
    from payments pay join orders o on o.id = pay.order_id ${where}
    order by pay.created_at desc, pay.id limit ${pg.limit} offset ${pg.offset}`);
  return {
    items: list.map((r) => ({
      id: r.id,
      order: { id: r.orderId, number: r.number },
      provider: r.provider,
      providerRef: r.providerRef,
      status: r.status,
      amount: money(r.amount),
      refunded: money(r.refunded),
      createdAt: iso(r.createdAt)!,
    })),
    page: pg.page,
    pageCount: pg.pageCount,
    total: pg.total,
  };
}

export async function listRefunds(query: { page?: number }): Promise<AdminRefundList> {
  const pg = await paginate(sql`from refunds r`, query.page);
  const list = await rows<{ id: string; orderId: string; number: string; store: string | null; amount: number; status: string; reason: string; fromReturn: boolean; createdAt: Date }>(sql`
    select r.id, o.id as "orderId", o.number, s.name as store, r.amount, r.status, r.reason, r.return_id is not null as "fromReturn", r.created_at as "createdAt"
    from refunds r join payments p on p.id = r.payment_id join orders o on o.id = p.order_id
      left join seller_orders so on so.id = r.seller_order_id left join stores s on s.id = so.store_id
    order by r.created_at desc, r.id limit ${pg.limit} offset ${pg.offset}`);
  return {
    items: list.map(({ orderId, number, ...r }) => ({ ...r, order: { id: orderId, number }, amount: money(r.amount), createdAt: iso(r.createdAt)! })),
    page: pg.page,
    pageCount: pg.pageCount,
    total: pg.total,
  };
}

// ---- Returns ----

/** The store is past its deadline: no answer to a request, or no receipt of a parcel sent back. */
export const STALE = sql`((r.status = 'requested' and r.created_at < now() - make_interval(days => ${RETURN_ANSWER_DAYS}))
  or (r.status = 'shipped_back' and r.shipped_back_at < now() - make_interval(days => ${RETURN_RECEIVE_DAYS})))`;

export async function listReturns(query: { status?: ReturnStatus; stale?: "1"; page?: number }): Promise<AdminReturnList> {
  const where = sql`where true ${query.status ? sql`and r.status = ${query.status}` : sql``} ${query.stale ? sql`and ${STALE}` : sql``}`;
  const pg = await paginate(sql`from returns r ${where}`, query.page);
  const list = await rows<{
    id: string; orderId: string; number: string; storeId: string; storeName: string; status: ReturnStatus; reason: string; units: number;
    createdAt: Date; updatedAt: Date; stale: boolean;
  }>(sql`
    select r.id, o.id as "orderId", o.number, s.id as "storeId", s.name as "storeName", r.status, r.reason,
      (select coalesce(sum(quantity), 0) from return_items ri where ri.return_id = r.id)::int as units,
      r.created_at as "createdAt", r.updated_at as "updatedAt", ${STALE} as stale
    from returns r join seller_orders so on so.id = r.seller_order_id join orders o on o.id = r.order_id join stores s on s.id = so.store_id
    ${where} order by ${STALE} desc, r.created_at asc, r.id limit ${pg.limit} offset ${pg.offset}`);
  return {
    items: list.map((r) => ({
      id: r.id,
      order: { id: r.orderId, number: r.number },
      store: { id: r.storeId, name: r.storeName },
      status: r.status,
      reason: r.reason,
      units: r.units,
      createdAt: iso(r.createdAt)!,
      updatedAt: iso(r.updatedAt)!,
      stale: r.stale,
    })),
    page: pg.page,
    pageCount: pg.pageCount,
    total: pg.total,
  };
}

/**
 * An admin acts for a store that let a return wait past its deadline (ADR-048). The usual
 * return code runs with the store's id, so stock, refund, ledger, emails and notices are
 * the same as when the store acts; the audit row names the admin.
 */
export async function actOnReturn(
  adminId: string,
  id: string,
  action: { type: "approve" } | { type: "reject"; reason: string } | { type: "receive"; restock: boolean },
) {
  await db.transaction(async (tx) => {
    const [r] = await rows<{ storeId: string; stale: boolean }>(sql`
      select so.store_id as "storeId", ${STALE} as stale from returns r join seller_orders so on so.id = r.seller_order_id
      where r.id = ${id} for update of r`, tx);
    if (!r) throw new DomainError("not_found", 404);
    if (!r.stale) throw new DomainError("not_overdue", 409);
    const actor = adminActor(adminId);
    if (action.type === "approve") await returnActions.approveReturn(tx, r.storeId, actor, id);
    else if (action.type === "reject") await returnActions.rejectReturn(tx, r.storeId, actor, id, action.reason);
    else await returnActions.receiveReturn(tx, r.storeId, actor, id, action.restock);
  });
}

// ---- Stock ----

export async function listMovements(query: { q?: string; reason?: string; page?: number }): Promise<AdminMovementList> {
  const term = like(query.q);
  const where = sql`where true ${query.reason ? sql`and m.reason = ${query.reason}` : sql``}
    ${term ? sql`and (v.sku ilike ${term} or p.title ilike ${term} or o.number ilike ${term})` : sql``}`;
  const from = sql`from inventory_movements m join product_variants v on v.id = m.variant_id join products p on p.id = v.product_id
    join stores s on s.id = p.store_id left join orders o on o.id = m.order_id`;
  const pg = await paginate(sql`${from} ${where}`, query.page);
  const list = await rows<{
    id: string; sku: string; title: string; store: string; reason: string; deltaOnHand: number; deltaReserved: number;
    orderId: string | null; number: string | null; note: string | null; createdAt: Date;
  }>(sql`
    select m.id, v.sku, p.title, s.name as store, m.reason, m.delta_on_hand as "deltaOnHand", m.delta_reserved as "deltaReserved",
      o.id as "orderId", o.number, m.note, m.created_at as "createdAt"
    ${from} ${where} order by m.created_at desc, m.id limit ${pg.limit} offset ${pg.offset}`);
  return {
    items: list.map(({ orderId, number, ...r }) => ({ ...r, order: orderId ? { id: orderId, number: number! } : null, createdAt: iso(r.createdAt)! })),
    page: pg.page,
    pageCount: pg.pageCount,
    total: pg.total,
  };
}

export async function listReservations(query: { status?: string; page?: number }): Promise<AdminReservationList> {
  const status = query.status ?? "active";
  const pg = await paginate(sql`from stock_reservations r where r.status = ${status}`, query.page);
  const list = await rows<{ id: string; sku: string; title: string; quantity: number; status: string; orderId: string; number: string; expiresAt: Date; createdAt: Date }>(sql`
    select r.id, v.sku, p.title, r.quantity, r.status, o.id as "orderId", o.number, r.expires_at as "expiresAt", r.created_at as "createdAt"
    from stock_reservations r join product_variants v on v.id = r.variant_id join products p on p.id = v.product_id join orders o on o.id = r.order_id
    where r.status = ${status} order by r.expires_at asc, r.id limit ${pg.limit} offset ${pg.offset}`);
  return {
    items: list.map(({ orderId, number, ...r }) => ({ ...r, order: { id: orderId, number }, expiresAt: iso(r.expiresAt)!, createdAt: iso(r.createdAt)! })),
    page: pg.page,
    pageCount: pg.pageCount,
    total: pg.total,
  };
}
