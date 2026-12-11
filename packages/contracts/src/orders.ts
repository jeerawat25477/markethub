import { Type as T, type Static } from "@sinclair/typebox";
import { GeoArea } from "./account";
import { OptionDto } from "./cart";
import { ImageDto, LocalizedText, MoneyDto } from "./catalog";
import { ShippingCode, Totals } from "./checkout";
import { Cancellation, ReturnDto } from "./returns";
import { ShipmentDto } from "./shipping";

export const OrderStatus = T.Union([
  T.Literal("pending_payment"),
  T.Literal("paid"),
  T.Literal("processing"),
  T.Literal("completed"),
  T.Literal("cancelled"),
]);
export type OrderStatus = Static<typeof OrderStatus>;
export const PaymentStatus = T.Union([
  T.Literal("pending"),
  T.Literal("succeeded"),
  T.Literal("failed"),
  T.Literal("partially_refunded"),
  T.Literal("refunded"),
]);
export type PaymentStatus = Static<typeof PaymentStatus>;
export const FulfillmentStatus = T.Union([
  T.Literal("unfulfilled"),
  T.Literal("packed"),
  T.Literal("shipped"),
  T.Literal("delivered"),
  T.Literal("cancelled"),
]);
export type FulfillmentStatus = Static<typeof FulfillmentStatus>;

/** Why an order was cancelled; the web maps these to messages. */
export const CancelReason = T.Union([
  T.Literal("payment_failed"),
  T.Literal("payment_timeout"),
  T.Literal("out_of_stock_after_payment"),
  T.Literal("cancelled_after_payment"),
  T.Null(),
]);

/** The delivery address copied into the order when it was placed. */
export const OrderAddress = T.Object({
  recipientName: T.String(),
  phone: T.String(),
  line1: T.String(),
  line2: T.Union([T.String(), T.Null()]),
  area: GeoArea,
});
export type OrderAddress = Static<typeof OrderAddress>;

export const OrderItemDto = T.Object({
  id: T.String(),
  productSlug: T.String(),
  title: T.String(),
  sku: T.String(),
  options: T.Array(OptionDto),
  image: T.Union([ImageDto, T.Null()]),
  unitPrice: MoneyDto,
  regularUnitPrice: MoneyDto,
  quantity: T.Integer(),
  lineTotal: MoneyDto,
});

export const SellerOrderDto = T.Object({
  id: T.String(),
  storeName: T.String(),
  fulfillmentStatus: FulfillmentStatus,
  shipping: T.Object({ code: ShippingCode, name: LocalizedText, etaDaysMin: T.Integer(), etaDaysMax: T.Integer() }),
  items: T.Array(OrderItemDto),
  /** The store coupon used; its amount is `totals.coupon`. */
  couponCode: T.Union([T.String(), T.Null()]),
  packedAt: T.Union([T.String(), T.Null()]),
  shipment: T.Union([ShipmentDto, T.Null()]),
  /** The buyer may confirm receipt now (shipped, not yet delivered). */
  canConfirmReceipt: T.Boolean(),
  totals: Totals,
  /** The buyer may cancel this store part now (paid, not packed yet). */
  canCancel: T.Boolean(),
  cancellation: T.Union([Cancellation, T.Null()]),
  /** Last moment to ask for a return (delivery + 7 days); null before delivery. */
  returnWindowEndsAt: T.Union([T.String(), T.Null()]),
  /** A return can be asked for now (inside the window, nothing open, something left to return). */
  canReturn: T.Boolean(),
  returns: T.Array(ReturnDto),
  /** Money given back for this store part so far. */
  refunded: MoneyDto,
  /** Units of each line that may still be returned, and the buyer's review of it (by order item id). */
  lines: T.Record(T.String(), T.Object({ returnable: T.Integer(), reviewId: T.Union([T.String(), T.Null()]), canReview: T.Boolean() })),
});

export const PaymentDto = T.Object({
  status: PaymentStatus,
  provider: T.String(),
  amount: MoneyDto,
  /** Where to pay while the order still waits for payment; null otherwise. */
  payUrl: T.Union([T.String(), T.Null()]),
  refunded: T.Union([MoneyDto, T.Null()]),
});

export const OrderDetailDto = T.Object({
  id: T.String(),
  number: T.String(),
  status: OrderStatus,
  cancelReason: CancelReason,
  createdAt: T.String(),
  paidAt: T.Union([T.String(), T.Null()]),
  cancelledAt: T.Union([T.String(), T.Null()]),
  paymentExpiresAt: T.String(),
  address: OrderAddress,
  sellerOrders: T.Array(SellerOrderDto),
  totals: Totals,
  payment: T.Union([PaymentDto, T.Null()]),
});
export type OrderDetailDto = Static<typeof OrderDetailDto>;

export const OrderSummaryDto = T.Object({
  id: T.String(),
  number: T.String(),
  status: OrderStatus,
  createdAt: T.String(),
  total: MoneyDto,
  itemCount: T.Integer(),
  storeCount: T.Integer(),
  firstItem: T.Object({ title: T.String(), image: T.Union([ImageDto, T.Null()]) }),
});
export type OrderSummaryDto = Static<typeof OrderSummaryDto>;

/** T.Number, not T.Integer: Elysia only coerces Number from query strings (the API floors it). */
export const OrderListQuery = T.Object({ page: T.Optional(T.Number({ minimum: 1, maximum: 1000 })) });
export const OrderList = T.Object({ items: T.Array(OrderSummaryDto), page: T.Integer(), pageCount: T.Integer() });
export type OrderList = Static<typeof OrderList>;
export const OrderIdParams = T.Object({ id: T.String({ format: "uuid" }) });

// ---- Mock payment gateway (ADR-002: simulated, no real money) ----
export const PaymentRefParams = T.Object({ ref: T.String({ pattern: "^mock_[A-Za-z0-9_-]{16,64}$" }) });

export const MockPaymentDto = T.Object({
  ref: T.String(),
  orderId: T.String(),
  orderNumber: T.String(),
  amount: MoneyDto,
  status: PaymentStatus,
  expiresAt: T.String(),
  /** False once paid, failed or past the time limit. */
  payable: T.Boolean(),
});
export type MockPaymentDto = Static<typeof MockPaymentDto>;

export const MockCompleteBody = T.Object(
  { outcome: T.Union([T.Literal("succeeded"), T.Literal("failed")]) },
  { additionalProperties: false },
);
export type MockCompleteBody = Static<typeof MockCompleteBody>;
export const MockCompleteResponse = T.Object({ orderId: T.String() });

export const WebhookResult = T.Object({
  result: T.Union([T.Literal("duplicate"), T.Literal("ignored"), T.Literal("paid"), T.Literal("failed"), T.Literal("refunded")]),
});
