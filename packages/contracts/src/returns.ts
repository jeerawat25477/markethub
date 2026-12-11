import { Type as T, type Static } from "@sinclair/typebox";
import { MoneyDto } from "./catalog";
import { Carrier, TRACKING_NUMBER_PATTERN } from "./shipping";

/** Days after delivery a buyer may ask to return; the store's money waits as long (ADR-041). */
export const RETURN_WINDOW_DAYS = 7;

export const ReturnStatus = T.Union([
  T.Literal("requested"),
  T.Literal("approved"),
  T.Literal("rejected"),
  T.Literal("cancelled"),
  T.Literal("shipped_back"),
  T.Literal("received"),
  T.Literal("refunded"),
]);
export type ReturnStatus = Static<typeof ReturnStatus>;
export const RETURN_REASONS = ["damaged", "wrong_item", "not_as_described", "changed_mind", "other"] as const;
export const ReturnReason = T.Union([
  T.Literal("damaged"),
  T.Literal("wrong_item"),
  T.Literal("not_as_described"),
  T.Literal("changed_mind"),
  T.Literal("other"),
]);
export type ReturnReason = Static<typeof ReturnReason>;

/** Who cancelled a paid store part, why and when. */
export const Cancellation = T.Object({ by: T.Union([T.Literal("customer"), T.Literal("seller")]), reason: T.String(), at: T.String() });
export type Cancellation = Static<typeof Cancellation>;

export const ReturnItemDto = T.Object({ orderItemId: T.String(), title: T.String(), sku: T.String(), quantity: T.Integer(), amount: MoneyDto });

export const ReturnDto = T.Object({
  id: T.String(),
  status: ReturnStatus,
  reason: ReturnReason,
  note: T.String(),
  rejectReason: T.Union([T.String(), T.Null()]),
  refund: MoneyDto,
  returnCarrier: T.Union([Carrier, T.Null()]),
  returnTracking: T.Union([T.String(), T.Null()]),
  restocked: T.Union([T.Boolean(), T.Null()]),
  items: T.Array(ReturnItemDto),
  createdAt: T.String(),
  approvedAt: T.Union([T.String(), T.Null()]),
  shippedBackAt: T.Union([T.String(), T.Null()]),
  receivedAt: T.Union([T.String(), T.Null()]),
  closedAt: T.Union([T.String(), T.Null()]),
});
export type ReturnDto = Static<typeof ReturnDto>;

/** A return as the buyer's list shows it. */
export const MyReturnDto = T.Composite([ReturnDto, T.Object({ orderId: T.String(), orderNumber: T.String(), storeName: T.String() })]);
export type MyReturnDto = Static<typeof MyReturnDto>;
export const MyReturnList = T.Object({ items: T.Array(MyReturnDto) });
export type MyReturnList = Static<typeof MyReturnList>;

/** A return as the store sees it. */
export const SellerReturnDto = T.Composite([
  ReturnDto,
  T.Object({ sellerOrderId: T.String(), orderNumber: T.String(), buyerName: T.String() }),
]);
export type SellerReturnDto = Static<typeof SellerReturnDto>;
export const SELLER_RETURN_TABS = ["requested", "approved", "shipped_back", "closed", "all"] as const;
export const SellerReturnTab = T.Union([T.Literal("requested"), T.Literal("approved"), T.Literal("shipped_back"), T.Literal("closed"), T.Literal("all")]);
export type SellerReturnTab = Static<typeof SellerReturnTab>;
export const SellerReturnListQuery = T.Object({ tab: T.Optional(SellerReturnTab), page: T.Optional(T.Number({ minimum: 1, maximum: 1000 })) });
export const SellerReturnList = T.Object({
  items: T.Array(SellerReturnDto),
  page: T.Integer(),
  pageCount: T.Integer(),
  /** Waiting for the store: new requests and parcels on their way back. */
  counts: T.Object({ requested: T.Integer(), shipped_back: T.Integer() }),
});
export type SellerReturnList = Static<typeof SellerReturnList>;

// ---- Bodies ----
export const CancelBody = T.Object({ reason: T.String({ minLength: 2, maxLength: 300 }) }, { additionalProperties: false });
export type CancelBody = Static<typeof CancelBody>;
export const CreateReturnBody = T.Object(
  {
    items: T.Array(T.Object({ orderItemId: T.String({ format: "uuid" }), quantity: T.Integer({ minimum: 1, maximum: 10 }) }, { additionalProperties: false }), {
      minItems: 1,
      maxItems: 50,
    }),
    reason: ReturnReason,
    note: T.String({ maxLength: 1000 }),
  },
  { additionalProperties: false },
);
export type CreateReturnBody = Static<typeof CreateReturnBody>;
export const ShipBackBody = T.Object({ carrier: Carrier, trackingNumber: T.String({ pattern: TRACKING_NUMBER_PATTERN }) }, { additionalProperties: false });
export type ShipBackBody = Static<typeof ShipBackBody>;
export const RejectReturnBody = T.Object({ reason: T.String({ minLength: 3, maxLength: 300 }) }, { additionalProperties: false });
export type RejectReturnBody = Static<typeof RejectReturnBody>;
export const ReceiveReturnBody = T.Object({ restock: T.Boolean() }, { additionalProperties: false });
export type ReceiveReturnBody = Static<typeof ReceiveReturnBody>;
export const ReturnIdParams = T.Object({ id: T.String({ format: "uuid" }) });

/** Errors from cancel and return routes. */
export const AFTER_SALE_ERRORS = [
  "wrong_state",
  "return_window_closed",
  "return_open",
  "too_many",
  "unknown_item",
  "not_refundable",
  "refund_too_large",
] as const;
