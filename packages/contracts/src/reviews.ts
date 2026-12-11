import { Type as T, type Static } from "@sinclair/typebox";
import { ImageDto, MoneyDto } from "./catalog";
import { OptionDto } from "./cart";

export const REVIEW_BODY_MAX = 2000;

export const ReviewDto = T.Object({
  id: T.String(),
  rating: T.Integer({ minimum: 1, maximum: 5 }),
  body: T.String(),
  /** First name and an initial, e.g. "สมชาย ก." */
  author: T.String(),
  /** The variant bought, e.g. "สี: ดำ · ขนาด: M". */
  options: T.Array(OptionDto),
  createdAt: T.String(),
  edited: T.Boolean(),
  sellerReply: T.Union([T.String(), T.Null()]),
  repliedAt: T.Union([T.String(), T.Null()]),
});
export type ReviewDto = Static<typeof ReviewDto>;

export const ReviewSummary = T.Object({
  average: T.Number(),
  count: T.Integer(),
  /** Reviews with 5, 4, 3, 2 and 1 stars, in that order. */
  histogram: T.Array(T.Integer(), { minItems: 5, maxItems: 5 }),
});
export type ReviewSummary = Static<typeof ReviewSummary>;

export const ReviewList = T.Object({ items: T.Array(ReviewDto), page: T.Integer(), pageCount: T.Integer(), summary: ReviewSummary });
export type ReviewList = Static<typeof ReviewList>;
export const ReviewListQuery = T.Object({
  page: T.Optional(T.Number({ minimum: 1, maximum: 1000 })),
  rating: T.Optional(T.Number({ minimum: 1, maximum: 5 })),
});

/** A line the buyer received: reviewed or still to review. */
export const ReviewableItem = T.Object({
  orderItemId: T.String(),
  orderId: T.String(),
  productSlug: T.String(),
  title: T.String(),
  options: T.Array(OptionDto),
  image: T.Union([ImageDto, T.Null()]),
  deliveredAt: T.String(),
  review: T.Union([T.Object({ id: T.String(), rating: T.Integer(), body: T.String(), sellerReply: T.Union([T.String(), T.Null()]) }), T.Null()]),
});
export type ReviewableItem = Static<typeof ReviewableItem>;
export const ReviewableList = T.Object({ items: T.Array(ReviewableItem) });
export type ReviewableList = Static<typeof ReviewableList>;

export const CreateReviewBody = T.Object(
  { orderItemId: T.String({ format: "uuid" }), rating: T.Integer({ minimum: 1, maximum: 5 }), body: T.String({ maxLength: REVIEW_BODY_MAX }) },
  { additionalProperties: false },
);
export type CreateReviewBody = Static<typeof CreateReviewBody>;
export const UpdateReviewBody = T.Object(
  { rating: T.Integer({ minimum: 1, maximum: 5 }), body: T.String({ maxLength: REVIEW_BODY_MAX }) },
  { additionalProperties: false },
);
export type UpdateReviewBody = Static<typeof UpdateReviewBody>;
export const ReviewIdParams = T.Object({ id: T.String({ format: "uuid" }) });
export const ProductSlugParams = T.Object({ slug: T.String({ maxLength: 200 }) });

/** A review as the store sees it (to reply). */
export const SellerReviewDto = T.Composite([ReviewDto, T.Object({ productTitle: T.String(), productSlug: T.String() })]);
export type SellerReviewDto = Static<typeof SellerReviewDto>;
export const SellerReviewList = T.Object({ items: T.Array(SellerReviewDto), page: T.Integer(), pageCount: T.Integer(), unanswered: T.Integer() });
export type SellerReviewList = Static<typeof SellerReviewList>;
export const SellerReviewListQuery = T.Object({
  page: T.Optional(T.Number({ minimum: 1, maximum: 1000 })),
  unanswered: T.Optional(T.Boolean()),
});
export const ReplyBody = T.Object({ reply: T.String({ minLength: 1, maxLength: 1000 }) }, { additionalProperties: false });
export type ReplyBody = Static<typeof ReplyBody>;

export const REVIEW_ERRORS = ["not_found", "not_delivered", "already_reviewed", "already_replied"] as const;

// ---- Store money (ledger, ADR-041) ----
export const LedgerType = T.Union([
  T.Literal("sale"),
  T.Literal("commission"),
  T.Literal("refund"),
  T.Literal("commission_reversal"),
  T.Literal("release"),
  T.Literal("payout"),
  T.Literal("adjustment"),
]);
export type LedgerType = Static<typeof LedgerType>;
export const LedgerBucket = T.Union([T.Literal("pending"), T.Literal("available")]);
export type LedgerBucket = Static<typeof LedgerBucket>;

export const LedgerEntryDto = T.Object({
  id: T.String(),
  type: LedgerType,
  bucket: LedgerBucket,
  amount: MoneyDto,
  orderNumber: T.Union([T.String(), T.Null()]),
  sellerOrderId: T.Union([T.String(), T.Null()]),
  createdAt: T.String(),
});
export type LedgerEntryDto = Static<typeof LedgerEntryDto>;

export const FinanceSummary = T.Object({
  /** Waiting for the return window to pass. */
  pending: MoneyDto,
  /** Ready to be paid out (payouts are made outside the system, Phase 7). */
  available: MoneyDto,
  month: T.String(),
  /** Totals for the month: positive sales, fees and refunds as positive numbers. */
  sales: MoneyDto,
  commission: MoneyDto,
  refunds: MoneyDto,
  commissionBack: MoneyDto,
  net: MoneyDto,
  commissionRate: T.Number(),
});
export type FinanceSummary = Static<typeof FinanceSummary>;
export const MONTH_PATTERN = "^\\d{4}-(0[1-9]|1[0-2])$";
export const FinanceQuery = T.Object({
  month: T.Optional(T.String({ pattern: MONTH_PATTERN })),
  page: T.Optional(T.Number({ minimum: 1, maximum: 1000 })),
});
export const LedgerEntryList = T.Object({ items: T.Array(LedgerEntryDto), page: T.Integer(), pageCount: T.Integer() });
export type LedgerEntryList = Static<typeof LedgerEntryList>;
