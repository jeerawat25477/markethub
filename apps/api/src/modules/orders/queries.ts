
import { sql } from "drizzle-orm";
import { db } from "@repo/db";
import { type OrderDetailDto, type OrderList, type OrderSummaryDto, RETURN_WINDOW_DAYS, type ShipmentDto, trackingUrl } from "@repo/contracts";
import { rows } from "../cart/queries";
import { loadReturns, stripRow } from "../returns/queries";
import { paymentProvider } from "../payments/provider";

export const ORDERS_PAGE_SIZE = 10;

const money = (amount: number) => ({ amount, currency: "THB" as const });
const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);
/** Return statuses that block a new request for the same store part. */
const OPEN_RETURN = new Set(["requested", "approved", "shipped_back", "received"]);

type SummaryRow = {
  id: string;
  number: string;
  status: OrderSummaryDto["status"];
  createdAt: Date;
  totalAmount: number;
  itemCount: number;
  storeCount: number;
  firstTitle: string;
  firstImage: string | null;
  total: number;
};

export async function listOrders(userId: string, page: number, urlFor: (key: string) => string): Promise<OrderList> {
  const found = await rows<SummaryRow>(sql`
    select o.id, o.number, o.status, o.created_at as "createdAt", o.total_amount as "totalAmount",
      (select coalesce(sum(oi.quantity), 0)::int from order_items oi join seller_orders so on so.id = oi.seller_order_id where so.order_id = o.id) as "itemCount",
      (select count(*)::int from seller_orders so where so.order_id = o.id) as "storeCount",
      f.product_title as "firstTitle", f.image_key as "firstImage",
      count(*) over ()::int as total
    from orders o
    left join lateral (
      select oi.product_title, oi.image_key from order_items oi join seller_orders so on so.id = oi.seller_order_id
      where so.order_id = o.id order by so.store_name, oi.created_at limit 1
    ) f on true
    where o.user_id = ${userId}
    order by o.created_at desc
    limit ${ORDERS_PAGE_SIZE} offset ${(page - 1) * ORDERS_PAGE_SIZE}`);
  const total = found[0]?.total ?? 0;
  return {
    items: found.map((r) => ({
      id: r.id,
      number: r.number,
      status: r.status,
      createdAt: iso(r.createdAt)!,
      total: money(r.totalAmount),
      itemCount: r.itemCount,
      storeCount: r.storeCount,
      firstItem: { title: r.firstTitle, image: r.firstImage ? { url: urlFor(r.firstImage), alt: r.firstTitle } : null },
    })),
    page,
    pageCount: Math.max(1, Math.ceil(total / ORDERS_PAGE_SIZE)),
  };
}

export async function getOrder(userId: string, id: string, urlFor: (key: string) => string): Promise<OrderDetailDto | null> {
  const [o] = await rows<{
    id: string;
    number: string;
    status: OrderDetailDto["status"];
    cancelReason: OrderDetailDto["cancelReason"];
    createdAt: Date;
    paidAt: Date | null;
    cancelledAt: Date | null;
    paymentExpiresAt: Date;
    payable: boolean;
    shippingAddress: OrderDetailDto["address"];
    subtotalAmount: number;
    discountAmount: number;
    shippingAmount: number;
    vatAmount: number;
    totalAmount: number;
    couponAmount: number;
  }>(sql`
    select id, number, status, cancel_reason as "cancelReason", created_at as "createdAt", paid_at as "paidAt",
      cancelled_at as "cancelledAt", payment_expires_at as "paymentExpiresAt", (payment_expires_at > now()) as payable,
      shipping_address as "shippingAddress", subtotal_amount as "subtotalAmount", discount_amount as "discountAmount",
      shipping_amount as "shippingAmount", vat_amount as "vatAmount", total_amount as "totalAmount",
      (select coalesce(sum(so.coupon_amount), 0)::int from seller_orders so where so.order_id = orders.id) as "couponAmount"
    from orders where id = ${id} and user_id = ${userId}`);
  if (!o) return null;

  const sellerOrders = await rows<{
    id: string;
    storeName: string;
    fulfillmentStatus: OrderDetailDto["sellerOrders"][number]["fulfillmentStatus"];
    shippingMethod: { code: "standard" | "express"; nameTh: string; nameEn: string; etaDaysMin: number; etaDaysMax: number };
    subtotalAmount: number;
    discountAmount: number;
    shippingAmount: number;
    vatAmount: number;
    totalAmount: number;
    couponCode: string | null;
    couponAmount: number;
    packedAt: Date | null;
    carrier: ShipmentDto["carrier"] | null;
    trackingNumber: string | null;
    shippedAt: Date | null;
    deliveredAt: Date | null;
    deliveredBy: "customer" | "auto" | null;
    soDeliveredAt: Date | null;
    cancelledAt: Date | null;
    cancelledBy: "customer" | "seller" | null;
    cancelReason: string | null;
    returnWindowEndsAt: Date | null;
    windowOpen: boolean;
    refunded: number;
  }>(sql`
    select so.id, so.store_name as "storeName", so.fulfillment_status as "fulfillmentStatus", so.shipping_method as "shippingMethod",
      so.subtotal_amount as "subtotalAmount", so.discount_amount as "discountAmount", so.shipping_amount as "shippingAmount",
      so.vat_amount as "vatAmount", so.total_amount as "totalAmount", so.coupon_code as "couponCode", so.coupon_amount as "couponAmount",
      so.packed_at as "packedAt", sh.carrier, sh.tracking_number as "trackingNumber", sh.shipped_at as "shippedAt",
      sh.delivered_at as "deliveredAt", sh.delivered_by as "deliveredBy", so.delivered_at as "soDeliveredAt",
      so.cancelled_at as "cancelledAt", so.cancelled_by as "cancelledBy", so.cancel_reason as "cancelReason",
      so.delivered_at + make_interval(days => ${RETURN_WINDOW_DAYS}) as "returnWindowEndsAt",
      coalesce(so.delivered_at + make_interval(days => ${RETURN_WINDOW_DAYS}) > now(), false) as "windowOpen",
      (select coalesce(sum(rf.amount), 0)::int from refunds rf where rf.seller_order_id = so.id and rf.status = 'succeeded') as refunded
    from seller_orders so left join shipments sh on sh.seller_order_id = so.id
    where so.order_id = ${id} order by so.store_name`);
  const items = await rows<{
    id: string;
    sellerOrderId: string;
    productSlug: string;
    productTitle: string;
    sku: string;
    options: { name: string; nameEn?: string; value: string }[];
    imageKey: string | null;
    regularUnitAmount: number;
    unitAmount: number;
    quantity: number;
    lineTotalAmount: number;
  }>(sql`
    select oi.id, oi.seller_order_id as "sellerOrderId", oi.product_slug as "productSlug", oi.product_title as "productTitle", oi.sku,
      oi.options, oi.image_key as "imageKey", oi.regular_unit_amount as "regularUnitAmount", oi.unit_amount as "unitAmount",
      oi.quantity, oi.line_total_amount as "lineTotalAmount"
    from order_items oi join seller_orders so on so.id = oi.seller_order_id where so.order_id = ${id} order by oi.created_at`);
  const returns = await loadReturns(db, sql`r.order_id = ${id}`);
  const reviewed = new Map(
    (
      await rows<{ orderItemId: string; id: string }>(sql`
      select r.order_item_id as "orderItemId", r.id from reviews r join order_items oi on oi.id = r.order_item_id
      join seller_orders so on so.id = oi.seller_order_id where so.order_id = ${id}`)
    ).map((x) => [x.orderItemId, x.id]),
  );
  const returnedQty = new Map<string, number>();
  for (const ret of returns) {
    if (ret.status === "rejected" || ret.status === "cancelled") continue;
    for (const i of ret.items) returnedQty.set(i.orderItemId, (returnedQty.get(i.orderItemId) ?? 0) + i.quantity);
  }
  const [payment] = await rows<{ status: "pending" | "succeeded" | "failed" | "partially_refunded" | "refunded"; provider: string; providerRef: string; amount: number; refunded: number | null }>(sql`
    select p.status, p.provider, p.provider_ref as "providerRef", p.amount,
      (select sum(r.amount)::int from refunds r where r.payment_id = p.id and r.status = 'succeeded') as refunded
    from payments p where p.order_id = ${id} order by p.created_at desc limit 1`);

  const totals = (
    t: { subtotalAmount: number; discountAmount: number; couponAmount: number; shippingAmount: number; vatAmount: number; totalAmount: number },
    itemCount: number,
  ) => ({
    itemCount,
    subtotal: money(t.subtotalAmount),
    discount: money(t.discountAmount),
    coupon: money(t.couponAmount),
    shipping: money(t.shippingAmount),
    vat: money(t.vatAmount),
    total: money(t.totalAmount),
  });

  return {
    id: o.id,
    number: o.number,
    status: o.status,
    cancelReason: o.cancelReason,
    createdAt: iso(o.createdAt)!,
    paidAt: iso(o.paidAt),
    cancelledAt: iso(o.cancelledAt),
    paymentExpiresAt: iso(o.paymentExpiresAt)!,
    address: o.shippingAddress,
    sellerOrders: sellerOrders.map((s) => {
      const mine = items.filter((i) => i.sellerOrderId === s.id);
      const soReturns = returns.filter((x) => x.sellerOrderId === s.id);
      return {
        id: s.id,
        storeName: s.storeName,
        fulfillmentStatus: s.fulfillmentStatus,
        shipping: { code: s.shippingMethod.code, name: { th: s.shippingMethod.nameTh, en: s.shippingMethod.nameEn }, etaDaysMin: s.shippingMethod.etaDaysMin, etaDaysMax: s.shippingMethod.etaDaysMax },
        items: mine.map((i) => ({
          id: i.id,
          productSlug: i.productSlug,
          title: i.productTitle,
          sku: i.sku,
          options: i.options.map((opt) => ({ name: { th: opt.name, en: opt.nameEn ?? opt.name }, value: opt.value })),
          image: i.imageKey ? { url: urlFor(i.imageKey), alt: i.productTitle } : null,
          unitPrice: money(i.unitAmount),
          regularUnitPrice: money(i.regularUnitAmount),
          quantity: i.quantity,
          lineTotal: money(i.lineTotalAmount),
        })),
        couponCode: s.couponCode,
        packedAt: iso(s.packedAt),
        shipment:
          s.carrier && s.trackingNumber && s.shippedAt
            ? {
                carrier: s.carrier,
                trackingNumber: s.trackingNumber,
                trackingUrl: trackingUrl(s.carrier, s.trackingNumber),
                shippedAt: iso(s.shippedAt)!,
                deliveredAt: iso(s.deliveredAt),
                deliveredBy: s.deliveredBy,
              }
            : null,
        canConfirmReceipt: s.fulfillmentStatus === "shipped",
        totals: totals(s, mine.reduce((a, i) => a + i.quantity, 0)),
        canCancel: s.fulfillmentStatus === "unfulfilled" && (o.status === "paid" || o.status === "processing"),
        cancellation: s.cancelledAt && s.cancelledBy ? { by: s.cancelledBy, reason: s.cancelReason ?? "", at: iso(s.cancelledAt)! } : null,
        returnWindowEndsAt: iso(s.returnWindowEndsAt),
        canReturn:
          s.fulfillmentStatus === "delivered" &&
          s.windowOpen &&
          !soReturns.some((x) => OPEN_RETURN.has(x.status)) &&
          mine.some((i) => i.quantity > (returnedQty.get(i.id) ?? 0)),
        returns: soReturns.map(stripRow),
        refunded: money(s.refunded),
        lines: Object.fromEntries(
          mine.map((i) => [
            i.id,
            {
              returnable: s.fulfillmentStatus === "delivered" ? Math.max(0, i.quantity - (returnedQty.get(i.id) ?? 0)) : 0,
              reviewId: reviewed.get(i.id) ?? null,
              canReview: s.fulfillmentStatus === "delivered" && !reviewed.has(i.id),
            },
          ]),
        ),
      };
    }),
    totals: totals(o, items.reduce((a, i) => a + i.quantity, 0)),
    payment: payment
      ? {
          status: payment.status,
          provider: payment.provider,
          amount: money(payment.amount),
          payUrl: payment.status === "pending" && o.status === "pending_payment" && o.payable ? paymentProvider.payUrl(payment.providerRef) : null,
          refunded: payment.refunded ? money(payment.refunded) : null,
        }
      : null,
  };
}

/** The mock gateway's view of one payment (only the payer may see it). */
export async function mockPayment(userId: string, ref: string) {
  const [row] = await rows<{
    ref: string;
    orderId: string;
    orderNumber: string;
    amount: number;
    status: "pending" | "succeeded" | "failed" | "refunded";
    expiresAt: Date;
    payable: boolean;
  }>(sql`
    select p.provider_ref as ref, o.id as "orderId", o.number as "orderNumber", p.amount, p.status, o.payment_expires_at as "expiresAt",
      (p.status = 'pending' and o.status = 'pending_payment' and o.payment_expires_at > now()) as payable
    from payments p join orders o on o.id = p.order_id
    where p.provider_ref = ${ref} and p.provider = 'mock' and o.user_id = ${userId}`);
  return row ? { ...row, amount: money(row.amount), expiresAt: iso(row.expiresAt)! } : null;
}

