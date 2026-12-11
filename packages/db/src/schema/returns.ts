import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { timestamps } from "./columns";
import { orderItems, orders, sellerOrders } from "./orders";
import { CARRIERS } from "./shipping";

/** Allowed values; transitions live in `apps/api/src/modules/orders/state.ts` (machine "return"). */
export const RETURN_STATUSES = ["requested", "approved", "rejected", "cancelled", "shipped_back", "received", "refunded"] as const;
export const RETURN_REASONS = ["damaged", "wrong_item", "not_as_described", "changed_mind", "other"] as const;
/** Statuses that still hold the store's money in "pending" (ADR-041). */
export const OPEN_RETURN_STATUSES = ["requested", "approved", "shipped_back", "received"] as const;

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

/**
 * A buyer's request to send items back to one store (Phase 6, ADR-043). The store approves,
 * the buyer ships with a tracking number, the store confirms receipt, then the money goes back.
 */
export const returns = pgTable(
  "returns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sellerOrderId: uuid("seller_order_id")
      .notNull()
      .references(() => sellerOrders.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: text("status", { enum: RETURN_STATUSES }).notNull().default("requested"),
    reason: text("reason", { enum: RETURN_REASONS }).notNull(),
    note: text("note").notNull().default(""),
    rejectReason: text("reject_reason"),
    returnCarrier: text("return_carrier", { enum: CARRIERS }),
    returnTracking: text("return_tracking"),
    /** What the buyer gets back: the returned lines as paid (after item discounts and coupon). */
    refundAmount: integer("refund_amount").notNull(),
    currency: text("currency").notNull().default("THB"),
    restocked: boolean("restocked"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    shippedBackAt: timestamp("shipped_back_at", { withTimezone: true }),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("returns_status_chk", sql`${t.status} in (${inList(RETURN_STATUSES)})`),
    check("returns_reason_chk", sql`${t.reason} in (${inList(RETURN_REASONS)})`),
    check("returns_amount_chk", sql`${t.refundAmount} > 0`),
    check("returns_reject_chk", sql`(${t.status} = 'rejected') = (${t.rejectReason} is not null)`),
    check("returns_tracking_chk", sql`${t.returnTracking} is null or ${t.returnTracking} ~ '^[A-Za-z0-9-]{6,40}$'`),
    // One open request per store order at a time
    uniqueIndex("returns_open_uq").on(t.sellerOrderId).where(sql`${t.status} in (${inList(OPEN_RETURN_STATUSES)})`),
    index("returns_user_idx").on(t.userId, t.createdAt),
    index("returns_seller_order_idx").on(t.sellerOrderId),
  ],
);

export const returnItems = pgTable(
  "return_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    returnId: uuid("return_id")
      .notNull()
      .references(() => returns.id, { onDelete: "cascade" }),
    orderItemId: uuid("order_item_id")
      .notNull()
      .references(() => orderItems.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    /** This line's part of refund_amount. */
    amount: integer("amount").notNull(),
  },
  (t) => [
    uniqueIndex("return_items_line_uq").on(t.returnId, t.orderItemId),
    check("return_items_quantity_chk", sql`${t.quantity} >= 1`),
    check("return_items_amount_chk", sql`${t.amount} >= 0`),
  ],
);
