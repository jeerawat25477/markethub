/** The seller's view of orders: their own store's seller orders, once paid. */
import { sql } from "drizzle-orm";
import { type SellerOrderDetail, type SellerOrderList, type SellerOrderListQuery, trackingUrl } from "@repo/contracts";

import { DomainError } from "../../lib/errors";
import { escapeLike } from "@repo/db";
import { rows } from "../cart/queries";
import type { SellerContext } from "./store";

const PAGE = 20;
const money = (amount: number) => ({ amount, currency: "THB" as const });
const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);
// Paid at some point: cancelled-after-payment orders stay in the list (orders refunded before being paid never were)
const PAID = sql`o.paid_at is not null`;

const TAB = {
  to_pack: sql`so.fulfillment_status = 'unfulfilled'`,
  to_ship: sql`so.fulfillment_status = 'packed'`,
  shipped: sql`so.fulfillment_status = 'shipped'`,
  delivered: sql`so.fulfillment_status = 'delivered'`,
  cancelled: sql`so.fulfillment_status = 'cancelled'`,
  all: sql`true`,
} as const;

export async function listOrders(ctx: SellerContext, query: SellerOrderListQuery & { page: number }): Promise<SellerOrderList> {
  const tab = query.tab ?? "to_pack";
  const q = query.q?.trim();
  const where = sql`so.store_id = ${ctx.storeId} and ${PAID} and ${TAB[tab]} ${q ? sql`and o.number ilike ${`%${escapeLike(q)}%`}` : sql``}`;
  const [{ total }] = (await rows<{ total: number }>(
    sql`select count(*)::int as total from seller_orders so join orders o on o.id = so.order_id where ${where}`,
  )) as [{ total: number }];
  const items = await rows<{
    id: string; orderNumber: string; paidAt: Date; recipientName: string; itemCount: number; total: number;
    fulfillmentStatus: SellerOrderDetail["fulfillmentStatus"]; shippingMethod: { nameTh: string; nameEn: string };
  }>(sql`
    select so.id, o.number as "orderNumber", o.paid_at as "paidAt", o.shipping_address->>'recipientName' as "recipientName",
      (select coalesce(sum(quantity), 0)::int from order_items oi where oi.seller_order_id = so.id) as "itemCount",
      so.total_amount as total, so.fulfillment_status as "fulfillmentStatus", so.shipping_method as "shippingMethod"
    from seller_orders so join orders o on o.id = so.order_id
    where ${where}
    order by ${tab === "to_pack" || tab === "to_ship" ? sql`o.paid_at asc` : sql`o.paid_at desc`}, so.id
    limit ${PAGE} offset ${(query.page - 1) * PAGE}`);
  const [counts] = await rows<{ to_pack: number; to_ship: number }>(sql`
    select count(*) filter (where so.fulfillment_status = 'unfulfilled')::int as to_pack,
           count(*) filter (where so.fulfillment_status = 'packed')::int as to_ship
    from seller_orders so join orders o on o.id = so.order_id where so.store_id = ${ctx.storeId} and ${PAID}`);
  return {
    items: items.map((i) => ({
      id: i.id,
      orderNumber: i.orderNumber,
      paidAt: iso(i.paidAt)!,
      recipientName: i.recipientName,
      itemCount: i.itemCount,
      total: money(i.total),
      fulfillmentStatus: i.fulfillmentStatus,
      shippingName: { th: i.shippingMethod.nameTh, en: i.shippingMethod.nameEn },
    })),
    page: query.page,
    pageCount: Math.max(1, Math.ceil(total / PAGE)),
    total,
    counts: counts!,
  };
}

export async function getOrder(ctx: SellerContext, id: string, urlFor: (key: string) => string): Promise<SellerOrderDetail> {
  const [so] = await rows<{
    id: string; orderNumber: string; orderStatus: SellerOrderDetail["orderStatus"]; paidAt: Date; fulfillmentStatus: SellerOrderDetail["fulfillmentStatus"];
    address: SellerOrderDetail["address"]; shippingMethod: { code: "standard" | "express"; nameTh: string; nameEn: string; etaDaysMin: number; etaDaysMax: number };
    subtotal: number; discount: number; coupon: number; shipping: number; vat: number; total: number; couponCode: string | null; packedAt: Date | null;
    carrier: NonNullable<SellerOrderDetail["shipment"]>["carrier"] | null; trackingNumber: string | null; shippedAt: Date | null; deliveredAt: Date | null;
    deliveredBy: "customer" | "auto" | null;
    cancelledAt: Date | null; cancelledBy: "customer" | "seller" | null; cancelReason: string | null; commission: number; refunded: number;
  }>(sql`
    select so.id, o.number as "orderNumber", o.status as "orderStatus", o.paid_at as "paidAt", so.fulfillment_status as "fulfillmentStatus",
      o.shipping_address as address, so.shipping_method as "shippingMethod", so.subtotal_amount as subtotal, so.discount_amount as discount,
      so.coupon_amount as coupon, so.shipping_amount as shipping, so.vat_amount as vat, so.total_amount as total, so.coupon_code as "couponCode",
      so.packed_at as "packedAt", sh.carrier, sh.tracking_number as "trackingNumber", sh.shipped_at as "shippedAt",
      sh.delivered_at as "deliveredAt", sh.delivered_by as "deliveredBy", so.cancelled_at as "cancelledAt",
      so.cancelled_by as "cancelledBy", so.cancel_reason as "cancelReason", so.commission_amount as commission,
      (select coalesce(sum(rf.amount), 0)::int from refunds rf where rf.seller_order_id = so.id and rf.status = 'succeeded') as refunded
    from seller_orders so join orders o on o.id = so.order_id left join shipments sh on sh.seller_order_id = so.id
    where so.id = ${id} and so.store_id = ${ctx.storeId} and ${PAID}`);
  if (!so) throw new DomainError("not_found", 404);
  const items = await rows<{
    id: string; productSlug: string; productTitle: string; sku: string; options: { name: string; nameEn?: string; value: string }[]; imageKey: string | null;
    regularUnitAmount: number; unitAmount: number; quantity: number; lineTotalAmount: number;
  }>(sql`
    select id, product_slug as "productSlug", product_title as "productTitle", sku, options, image_key as "imageKey",
      regular_unit_amount as "regularUnitAmount", unit_amount as "unitAmount", quantity, line_total_amount as "lineTotalAmount"
    from order_items where seller_order_id = ${so.id} order by created_at, sku`);
  const m = so.shippingMethod;
  return {
    id: so.id,
    orderNumber: so.orderNumber,
    orderStatus: so.orderStatus,
    paidAt: iso(so.paidAt)!,
    fulfillmentStatus: so.fulfillmentStatus,
    address: so.address,
    shipping: { code: m.code, name: { th: m.nameTh, en: m.nameEn }, etaDaysMin: m.etaDaysMin, etaDaysMax: m.etaDaysMax },
    items: items.map((i) => ({
      id: i.id,
      productSlug: i.productSlug,
      title: i.productTitle,
      sku: i.sku,
      options: i.options.map((o) => ({ name: { th: o.name, en: o.nameEn ?? o.name }, value: o.value })),
      image: i.imageKey ? { url: urlFor(i.imageKey), alt: i.productTitle } : null,
      unitPrice: money(i.unitAmount),
      regularUnitPrice: money(i.regularUnitAmount),
      quantity: i.quantity,
      lineTotal: money(i.lineTotalAmount),
    })),
    couponCode: so.couponCode,
    totals: {
      itemCount: items.reduce((a, i) => a + i.quantity, 0),
      subtotal: money(so.subtotal),
      discount: money(so.discount),
      coupon: money(so.coupon),
      shipping: money(so.shipping),
      vat: money(so.vat),
      total: money(so.total),
    },
    packedAt: iso(so.packedAt),
    shipment:
      so.carrier && so.trackingNumber && so.shippedAt
        ? {
            carrier: so.carrier,
            trackingNumber: so.trackingNumber,
            trackingUrl: trackingUrl(so.carrier, so.trackingNumber),
            shippedAt: iso(so.shippedAt)!,
            deliveredAt: iso(so.deliveredAt),
            deliveredBy: so.deliveredBy,
          }
        : null,
    canCancel: so.fulfillmentStatus === "unfulfilled" || so.fulfillmentStatus === "packed",
    cancellation: so.cancelledAt && so.cancelledBy ? { by: so.cancelledBy, reason: so.cancelReason ?? "", at: iso(so.cancelledAt)! } : null,
    refunded: money(so.refunded),
    commission: money(so.commission),
  };
}

