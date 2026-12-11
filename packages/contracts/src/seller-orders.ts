import { Type as T, type Static } from "@sinclair/typebox";
import { LocalizedText, MoneyDto } from "./catalog";
import { ShippingCode, Totals } from "./checkout";
import { FulfillmentStatus, OrderAddress, OrderItemDto, OrderStatus } from "./orders";
import { Cancellation } from "./returns";
import { Carrier, ShipmentDto, TRACKING_NUMBER_PATTERN } from "./shipping";

/** Tabs of the seller's order list. */
export const SELLER_ORDER_TABS = ["to_pack", "to_ship", "shipped", "delivered", "cancelled", "all"] as const;
export const SellerOrderTab = T.Union([
  T.Literal("to_pack"),
  T.Literal("to_ship"),
  T.Literal("shipped"),
  T.Literal("delivered"),
  T.Literal("cancelled"),
  T.Literal("all"),
]);
export type SellerOrderTab = Static<typeof SellerOrderTab>;

export const SellerOrderListQuery = T.Object({
  tab: T.Optional(SellerOrderTab),
  /** Part of the order number. */
  q: T.Optional(T.String({ maxLength: 40 })),
  page: T.Optional(T.Number({ minimum: 1, maximum: 1000 })),
});
export type SellerOrderListQuery = Static<typeof SellerOrderListQuery>;

export const SellerOrderListItem = T.Object({
  id: T.String(),
  orderNumber: T.String(),
  paidAt: T.String(),
  recipientName: T.String(),
  itemCount: T.Integer(),
  total: MoneyDto,
  fulfillmentStatus: FulfillmentStatus,
  shippingName: LocalizedText,
});
export type SellerOrderListItem = Static<typeof SellerOrderListItem>;

export const SellerOrderList = T.Object({
  items: T.Array(SellerOrderListItem),
  page: T.Integer(),
  pageCount: T.Integer(),
  total: T.Integer(),
  /** How many wait in each working tab, for the tab badges. */
  counts: T.Object({ to_pack: T.Integer(), to_ship: T.Integer() }),
});
export type SellerOrderList = Static<typeof SellerOrderList>;

export const SellerOrderDetail = T.Object({
  id: T.String(),
  orderNumber: T.String(),
  orderStatus: OrderStatus,
  paidAt: T.String(),
  fulfillmentStatus: FulfillmentStatus,
  address: OrderAddress,
  shipping: T.Object({ code: ShippingCode, name: LocalizedText, etaDaysMin: T.Integer(), etaDaysMax: T.Integer() }),
  items: T.Array(OrderItemDto),
  couponCode: T.Union([T.String(), T.Null()]),
  totals: Totals,
  packedAt: T.Union([T.String(), T.Null()]),
  shipment: T.Union([ShipmentDto, T.Null()]),
  /** The store may still cancel (paid, not shipped). */
  canCancel: T.Boolean(),
  cancellation: T.Union([Cancellation, T.Null()]),
  refunded: MoneyDto,
  commission: MoneyDto,
});
export type SellerOrderDetail = Static<typeof SellerOrderDetail>;

export const SellerOrderIdParams = T.Object({ id: T.String({ format: "uuid" }) });

export const ShipOrderBody = T.Object(
  { carrier: Carrier, trackingNumber: T.String({ pattern: TRACKING_NUMBER_PATTERN }) },
  { additionalProperties: false },
);
export type ShipOrderBody = Static<typeof ShipOrderBody>;

export const ReceivedParams = T.Object({ id: T.String({ format: "uuid" }), sellerOrderId: T.String({ format: "uuid" }) });

/** Errors from fulfillment routes: a step out of order, or the order is not paid. */
export const FULFILLMENT_ERRORS = ["wrong_state", "not_paid"] as const;

// ---- Notifications (the bell) ----

export const NotificationType = T.Union([
  T.Literal("order.new"),
  T.Literal("stock.low"),
  T.Literal("order.cancelled"),
  T.Literal("return.requested"),
  T.Literal("return.shipped_back"),
  T.Literal("product.approved"),
  T.Literal("product.rejected"),
  T.Literal("store.suspended"),
  T.Literal("store.reinstated"),
  T.Literal("payout.recorded"),
  T.Literal("coupon.disabled"),
  T.Literal("flash_deal.scheduled"),
]);
export type NotificationType = Static<typeof NotificationType>;

export const NotificationDto = T.Object({
  id: T.String(),
  type: NotificationType,
  /** order.new: orderNumber, total (satang) · stock.low: title, sku, available · order.cancelled / return.*: orderNumber · product.*: title, reason? · store.*: reason? · payout.recorded: amount (satang), reference · coupon.disabled: code, reason · flash_deal.scheduled: title, sku, dealAmount (satang), startsAt */
  data: T.Record(T.String(), T.Union([T.String(), T.Number()])),
  link: T.Union([T.String(), T.Null()]),
  read: T.Boolean(),
  createdAt: T.String(),
});
export type NotificationDto = Static<typeof NotificationDto>;

export const NotificationList = T.Object({ items: T.Array(NotificationDto), page: T.Integer(), pageCount: T.Integer(), unread: T.Integer() });
export type NotificationList = Static<typeof NotificationList>;
export const NotificationListQuery = T.Object({ page: T.Optional(T.Number({ minimum: 1, maximum: 1000 })) });
export const UnreadCount = T.Object({ unread: T.Integer() });
export type UnreadCount = Static<typeof UnreadCount>;
export const MarkReadBody = T.Union([
  T.Object({ ids: T.Array(T.String({ format: "uuid" }), { minItems: 1, maxItems: 100 }) }, { additionalProperties: false }),
  T.Object({ all: T.Literal(true) }, { additionalProperties: false }),
]);
export type MarkReadBody = Static<typeof MarkReadBody>;

// ---- Coupons (seller) ----
export const CouponIdParams = T.Object({ id: T.String({ format: "uuid" }) });
