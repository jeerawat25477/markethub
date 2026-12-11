import { Type as T, type Static } from "@sinclair/typebox";
import { AddressDto } from "./account";
import { CartLine, MAX_CART_LINE_QUANTITY } from "./cart";
import { LocalizedText, MoneyDto, StoreRef } from "./catalog";
import { AppliedCouponDto } from "./coupons";

export const ShippingCode = T.Union([T.Literal("standard"), T.Literal("express")]);
export type ShippingCode = Static<typeof ShippingCode>;

export const CreateCheckoutBody = T.Union([
  T.Object({ source: T.Literal("cart") }, { additionalProperties: false }),
  T.Object(
    {
      source: T.Literal("buy_now"),
      variantId: T.String({ format: "uuid" }),
      quantity: T.Integer({ minimum: 1, maximum: MAX_CART_LINE_QUANTITY }),
    },
    { additionalProperties: false },
  ),
]);
export type CreateCheckoutBody = Static<typeof CreateCheckoutBody>;

export const CheckoutCreated = T.Object({ id: T.String() });
export type CheckoutCreated = Static<typeof CheckoutCreated>;
export const CheckoutIdParams = T.Object({ id: T.String({ format: "uuid" }) });

export const UpdateCheckoutBody = T.Object(
  {
    addressId: T.Optional(T.String({ format: "uuid" })),
    shipping: T.Optional(T.Object({ storeId: T.String({ format: "uuid" }), code: ShippingCode }, { additionalProperties: false })),
    /** A store coupon code, or null to remove it. */
    coupon: T.Optional(T.Object({ storeId: T.String({ format: "uuid" }), code: T.Union([T.String({ minLength: 1, maxLength: 40 }), T.Null()]) }, { additionalProperties: false })),
  },
  { additionalProperties: false, minProperties: 1 },
);
export type UpdateCheckoutBody = Static<typeof UpdateCheckoutBody>;

export const ShippingOptionDto = T.Object({
  code: ShippingCode,
  name: LocalizedText,
  /** What this store pays for it with the current items (0 when the free threshold is met). */
  fee: MoneyDto,
  /** Usual fee before any free-shipping rule. */
  baseFee: MoneyDto,
  freeThreshold: T.Union([MoneyDto, T.Null()]),
  etaDaysMin: T.Integer(),
  etaDaysMax: T.Integer(),
});
export type ShippingOptionDto = Static<typeof ShippingOptionDto>;

export const Totals = T.Object({
  itemCount: T.Integer(),
  subtotal: MoneyDto,
  /** Flash-deal savings plus store coupons. */
  discount: MoneyDto,
  /** The store-coupon part of `discount`. */
  coupon: MoneyDto,
  shipping: MoneyDto,
  /** VAT 7% already included in `total`. */
  vat: MoneyDto,
  total: MoneyDto,
});
export type Totals = Static<typeof Totals>;

export const CheckoutGroup = T.Object({
  storeId: T.String(),
  store: StoreRef,
  lines: T.Array(CartLine),
  shippingOptions: T.Array(ShippingOptionDto),
  shippingCode: ShippingCode,
  coupon: T.Union([AppliedCouponDto, T.Null()]),
  totals: Totals,
});
export type CheckoutGroup = Static<typeof CheckoutGroup>;

/**
 * Why the order cannot be placed yet:
 * - empty: nothing to buy · no_address: no delivery address chosen
 * - price_changed: a price changed and the shopper has not seen it (acknowledge in the cart)
 * - stock: a line is out of stock, withdrawn or above the stock left
 * - coupon_invalid: a store coupon gives nothing now (remove or change it)
 */
export const CheckoutBlocker = T.Union([
  T.Literal("empty"),
  T.Literal("no_address"),
  T.Literal("price_changed"),
  T.Literal("stock"),
  T.Literal("coupon_invalid"),
]);
export type CheckoutBlocker = Static<typeof CheckoutBlocker>;

export const CheckoutDto = T.Object({
  id: T.String(),
  source: T.Union([T.Literal("cart"), T.Literal("buy_now")]),
  address: T.Union([AddressDto, T.Null()]),
  addresses: T.Array(AddressDto),
  groups: T.Array(CheckoutGroup),
  totals: Totals,
  blockers: T.Array(CheckoutBlocker),
  expiresAt: T.String(),
});
export type CheckoutDto = Static<typeof CheckoutDto>;

export const PlaceOrderBody = T.Object({ sessionId: T.String({ format: "uuid" }) }, { additionalProperties: false });
export type PlaceOrderBody = Static<typeof PlaceOrderBody>;

export const PlaceOrderResponse = T.Object({ orderId: T.String(), number: T.String(), paymentUrl: T.String() });
export type PlaceOrderResponse = Static<typeof PlaceOrderResponse>;

/** Placing an order failed because of what is in it (409), with the reasons. */
export const CheckoutErrorResponse = T.Object({ error: T.String(), blockers: T.Optional(T.Array(CheckoutBlocker)) });

/** Error codes from checkout and order routes; the web maps them to messages. */
export const CHECKOUT_ERRORS = [
  "not_found",
  "session_closed",
  "blocked",
  "out_of_stock",
  "idempotency_key_required",
  "idempotency_key_reused",
  "request_in_progress",
  "too_many_orders",
  "unknown_shipping",
  "coupon_unavailable",
  "coupon_per_user_limit",
] as const;
export type CheckoutError = (typeof CHECKOUT_ERRORS)[number];
