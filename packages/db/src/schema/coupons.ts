import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { stores } from "./catalog";
import { timestamps } from "./columns";
import { orders, sellerOrders } from "./orders";

export const COUPON_KINDS = ["percent", "amount"] as const;
export const REDEMPTION_STATUSES = ["reserved", "redeemed", "released"] as const;
/** Codes are stored upper case. Shared with contracts. */
export const COUPON_CODE_PATTERN = "^[A-Z0-9-]{4,20}$";
export const MAX_PERCENT_OFF = 90;

/**
 * A store's discount code (Phase 5B). One code per store per order. Money rules:
 * systemPatterns.md § เงิน; reserving and releasing a use: `packages/db/src/coupons.ts`.
 */
export const coupons = pgTable(
  "coupons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    kind: text("kind", { enum: COUPON_KINDS }).notNull(),
    percentOff: integer("percent_off"),
    amountOff: integer("amount_off"),
    /** Most a percent coupon may take off; null = no cap. */
    maxDiscountAmount: integer("max_discount_amount"),
    /** The store's items (after item discounts) must reach this. */
    minSpendAmount: integer("min_spend_amount").notNull().default(0),
    currency: text("currency").notNull().default("THB"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    /** Uses across all buyers; null = no limit. */
    usageLimit: integer("usage_limit"),
    perUserLimit: integer("per_user_limit").notNull().default(1),
    /** Uses held by unpaid orders count too; a cancelled order gives its use back. */
    usedCount: integer("used_count").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    /** Set when an admin switches the coupon off (Phase 7B); the store cannot switch it back on. */
    disabledReason: text("disabled_reason"),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    disabledBy: text("disabled_by").references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("coupons_store_code_uq").on(t.storeId, t.code),
    index("coupons_store_idx").on(t.storeId, t.createdAt),
    check("coupons_code_chk", sql`${t.code} ~ '^[A-Z0-9-]{4,20}$'`),
    check("coupons_kind_chk", sql`${t.kind} in ('percent', 'amount')`),
    check(
      "coupons_value_chk",
      sql`(${t.kind} = 'percent' and ${t.percentOff} between 1 and ${sql.raw(String(MAX_PERCENT_OFF))} and ${t.amountOff} is null)
       or (${t.kind} = 'amount' and ${t.amountOff} > 0 and ${t.percentOff} is null and ${t.maxDiscountAmount} is null)`,
    ),
    check("coupons_amounts_chk", sql`${t.minSpendAmount} >= 0 and coalesce(${t.maxDiscountAmount}, 1) > 0`),
    check("coupons_dates_chk", sql`${t.endsAt} > ${t.startsAt}`),
    check(
      "coupons_disabled_chk",
      sql`(${t.disabledReason} is null) = (${t.disabledAt} is null) and (${t.disabledReason} is null or not ${t.isActive})`,
    ),
    check(
      "coupons_usage_chk",
      sql`${t.perUserLimit} >= 1 and ${t.usedCount} >= 0 and (${t.usageLimit} is null or (${t.usageLimit} >= 1 and ${t.usedCount} <= ${t.usageLimit}))`,
    ),
  ],
);

/** One use of a coupon by one seller order: held while unpaid, kept once paid, given back on cancel. */
export const couponRedemptions = pgTable(
  "coupon_redemptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    couponId: uuid("coupon_id")
      .notNull()
      .references(() => coupons.id, { onDelete: "restrict" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    sellerOrderId: uuid("seller_order_id")
      .notNull()
      .unique()
      .references(() => sellerOrders.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    status: text("status", { enum: REDEMPTION_STATUSES }).notNull().default("reserved"),
    ...timestamps,
  },
  (t) => [
    index("coupon_redemptions_user_idx").on(t.couponId, t.userId),
    index("coupon_redemptions_order_idx").on(t.orderId),
    check("coupon_redemptions_status_chk", sql`${t.status} in ('reserved', 'redeemed', 'released')`),
    check("coupon_redemptions_amount_chk", sql`${t.amount} > 0`),
  ],
);
