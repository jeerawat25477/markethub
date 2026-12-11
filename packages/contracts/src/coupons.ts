import { Type as T, type Static } from "@sinclair/typebox";
import { MoneyDto } from "./catalog";

/** Same rule as the database check: upper-case letters, digits and dashes. */
export const COUPON_CODE_PATTERN = "^[A-Z0-9-]{4,20}$";
export const MAX_PERCENT_OFF = 90;

/** Normalise what a shopper typed ("ab-12 " → "AB-12"). */
export const normalizeCouponCode = (code: string) => code.trim().toUpperCase();

/**
 * Why a coupon gives nothing:
 * - not_found / inactive / not_started / expired / used_up: the code itself cannot be used
 * - per_user_limit: this buyer has used it as often as allowed
 * - min_spend: the store's items are below the minimum (`shortBy` says how much)
 */
export const COUPON_ISSUES = ["not_found", "inactive", "not_started", "expired", "used_up", "per_user_limit", "min_spend"] as const;
export const CouponIssueReason = T.Union([
  T.Literal("not_found"),
  T.Literal("inactive"),
  T.Literal("not_started"),
  T.Literal("expired"),
  T.Literal("used_up"),
  T.Literal("per_user_limit"),
  T.Literal("min_spend"),
]);
export type CouponIssueReason = Static<typeof CouponIssueReason>;

export const CouponIssue = T.Object({ reason: CouponIssueReason, shortBy: T.Union([MoneyDto, T.Null()]) });
export type CouponIssue = Static<typeof CouponIssue>;

/** A store's coupon as the cart and checkout show it. */
export const AppliedCouponDto = T.Object({
  code: T.String(),
  /** What it takes off now (0 while it has an issue). */
  discount: MoneyDto,
  issue: T.Union([CouponIssue, T.Null()]),
});
export type AppliedCouponDto = Static<typeof AppliedCouponDto>;

/** What a shopper types; the API normalises it before checking the pattern. */
const TypedCode = T.String({ minLength: 1, maxLength: 40 });

export const ApplyCouponBody = T.Object({ storeId: T.String({ format: "uuid" }), code: TypedCode }, { additionalProperties: false });
export type ApplyCouponBody = Static<typeof ApplyCouponBody>;
export const StoreIdParams = T.Object({ storeId: T.String({ format: "uuid" }) });

/** Error answer when a code is refused outright (422), with the reason. */
export const CouponErrorResponse = T.Object({ error: T.Literal("coupon_rejected"), reason: CouponIssueReason });
export type CouponErrorResponse = Static<typeof CouponErrorResponse>;

// ---- Seller: managing a store's coupons ----

export const SellerCouponDto = T.Object({
  id: T.String(),
  code: T.String(),
  kind: T.Union([T.Literal("percent"), T.Literal("amount")]),
  percentOff: T.Union([T.Integer(), T.Null()]),
  amountOff: T.Union([MoneyDto, T.Null()]),
  maxDiscount: T.Union([MoneyDto, T.Null()]),
  minSpend: MoneyDto,
  startsAt: T.String(),
  endsAt: T.String(),
  usageLimit: T.Union([T.Integer(), T.Null()]),
  perUserLimit: T.Integer(),
  usedCount: T.Integer(),
  isActive: T.Boolean(),
  /** active: usable now · scheduled: starts later · expired · disabled: switched off · used_up */
  state: T.Union([T.Literal("active"), T.Literal("scheduled"), T.Literal("expired"), T.Literal("disabled"), T.Literal("used_up")]),
  createdAt: T.String(),
  /** Set when an admin switched the coupon off (it stays off). */
  disabledReason: T.Union([T.String(), T.Null()]),
});
export type SellerCouponDto = Static<typeof SellerCouponDto>;

export const SellerCouponList = T.Object({ items: T.Array(SellerCouponDto) });
export type SellerCouponList = Static<typeof SellerCouponList>;

const Satang = T.Integer({ minimum: 0, maximum: 100_000_000 });
const When = T.String({ format: "date-time" });

/** Money fields are satang. percent coupons use percentOff (+ optional cap); amount coupons use amountOff. */
export const CreateCouponBody = T.Object(
  {
    code: TypedCode,
    kind: T.Union([T.Literal("percent"), T.Literal("amount")]),
    percentOff: T.Optional(T.Integer({ minimum: 1, maximum: MAX_PERCENT_OFF })),
    amountOff: T.Optional(T.Integer({ minimum: 1, maximum: 100_000_000 })),
    maxDiscountAmount: T.Optional(T.Union([T.Integer({ minimum: 1, maximum: 100_000_000 }), T.Null()])),
    minSpendAmount: Satang,
    startsAt: When,
    endsAt: When,
    usageLimit: T.Union([T.Integer({ minimum: 1, maximum: 1_000_000 }), T.Null()]),
    perUserLimit: T.Integer({ minimum: 1, maximum: 100 }),
  },
  { additionalProperties: false },
);
export type CreateCouponBody = Static<typeof CreateCouponBody>;

/** Value fields (kind, amounts, minimum) may change only while the coupon has never been used. */
export const UpdateCouponBody = T.Object(
  {
    kind: T.Optional(T.Union([T.Literal("percent"), T.Literal("amount")])),
    percentOff: T.Optional(T.Union([T.Integer({ minimum: 1, maximum: MAX_PERCENT_OFF }), T.Null()])),
    amountOff: T.Optional(T.Union([T.Integer({ minimum: 1, maximum: 100_000_000 }), T.Null()])),
    maxDiscountAmount: T.Optional(T.Union([T.Integer({ minimum: 1, maximum: 100_000_000 }), T.Null()])),
    minSpendAmount: T.Optional(Satang),
    startsAt: T.Optional(When),
    endsAt: T.Optional(When),
    usageLimit: T.Optional(T.Union([T.Integer({ minimum: 1, maximum: 1_000_000 }), T.Null()])),
    perUserLimit: T.Optional(T.Integer({ minimum: 1, maximum: 100 })),
    isActive: T.Optional(T.Boolean()),
  },
  { additionalProperties: false, minProperties: 1 },
);
export type UpdateCouponBody = Static<typeof UpdateCouponBody>;

export const SELLER_COUPON_ERRORS = ["code_taken", "coupon_in_use", "invalid_code", "invalid_value", "invalid_dates", "below_used"] as const;
