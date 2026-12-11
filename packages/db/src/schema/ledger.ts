import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { stores } from "./catalog";
import { sellerOrders } from "./orders";
import { refunds } from "./payments";
import { returns } from "./returns";

export const LEDGER_TYPES = ["sale", "commission", "refund", "commission_reversal", "release", "payout", "adjustment"] as const;
export const LEDGER_BUCKETS = ["pending", "available"] as const;

/**
 * A transfer to a store made outside the system and recorded by an admin (Phase 7A, ADR-047).
 * Nothing is sent from here: the row is the record, and its ledger "payout" row takes the
 * amount off the store's available balance.
 */
export const sellerPayouts = pgTable(
  "seller_payouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    currency: text("currency").notNull().default("THB"),
    /** The bank transfer reference the admin copied from the bank. */
    reference: text("reference").notNull(),
    note: text("note"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("seller_payouts_amount_chk", sql`${t.amount} > 0`),
    check("seller_payouts_reference_chk", sql`char_length(${t.reference}) between 1 and 100`),
    index("seller_payouts_store_idx").on(t.storeId, t.createdAt),
  ],
);

/**
 * A store's money, append-only (ADR-041): rows are only ever inserted, never changed.
 * Balance per bucket = sum(amount). A sale lands in "pending"; once the return window has
 * passed a pair of "release" rows moves the net to "available". No money is sent anywhere:
 * payouts made outside the system are recorded by an admin (Phase 7).
 */
export const sellerLedgerEntries = pgTable(
  "seller_ledger_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    sellerOrderId: uuid("seller_order_id").references(() => sellerOrders.id, { onDelete: "cascade" }),
    refundId: uuid("refund_id").references(() => refunds.id, { onDelete: "cascade" }),
    returnId: uuid("return_id").references(() => returns.id, { onDelete: "cascade" }),
    payoutId: uuid("payout_id").references(() => sellerPayouts.id, { onDelete: "cascade" }),
    type: text("type", { enum: LEDGER_TYPES }).notNull(),
    bucket: text("bucket", { enum: LEDGER_BUCKETS }).notNull(),
    /** Signed satang: + money for the store, − money taken off. */
    amount: integer("amount").notNull(),
    currency: text("currency").notNull().default("THB"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("ledger_type_chk", sql`${t.type} in ('sale', 'commission', 'refund', 'commission_reversal', 'release', 'payout', 'adjustment')`),
    check("ledger_bucket_chk", sql`${t.bucket} in ('pending', 'available')`),
    check("ledger_amount_chk", sql`${t.amount} <> 0`),
    check(
      "ledger_sign_chk",
      sql`(${t.type} in ('sale', 'commission_reversal') and ${t.amount} > 0)
       or (${t.type} in ('commission', 'refund', 'payout') and ${t.amount} < 0)
       or ${t.type} in ('release', 'adjustment')`,
    ),
    check("ledger_payout_chk", sql`(${t.type} = 'payout') = (${t.payoutId} is not null)`),
    check("ledger_order_chk", sql`${t.type} in ('payout', 'adjustment') or ${t.sellerOrderId} is not null`),
    // A store order is sold, charged and released once (one row per bucket for release)
    uniqueIndex("ledger_once_uq").on(t.sellerOrderId, t.type, t.bucket).where(sql`${t.type} in ('sale', 'commission', 'release')`),
    uniqueIndex("ledger_refund_uq").on(t.refundId, t.type).where(sql`${t.refundId} is not null`),
    uniqueIndex("ledger_payout_uq").on(t.payoutId).where(sql`${t.payoutId} is not null`),
    index("ledger_store_idx").on(t.storeId, t.createdAt),
    index("ledger_seller_order_idx").on(t.sellerOrderId),
  ],
);
