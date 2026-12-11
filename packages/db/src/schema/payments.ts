import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./columns";
import { orders, sellerOrders } from "./orders";
import { returns } from "./returns";

export const PAYMENT_STATUSES = ["pending", "succeeded", "failed", "partially_refunded", "refunded"] as const;
export const REFUND_STATUSES = ["requested", "approved", "succeeded", "rejected"] as const;

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    provider: text("provider").notNull(),
    providerRef: text("provider_ref").notNull().unique(),
    status: text("status", { enum: PAYMENT_STATUSES }).notNull().default("pending"),
    amount: integer("amount").notNull(),
    currency: text("currency").notNull().default("THB"),
    succeededAt: timestamp("succeeded_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("payments_status_chk", sql`${t.status} in ('pending', 'succeeded', 'failed', 'partially_refunded', 'refunded')`),
    check("payments_amount_chk", sql`${t.amount} > 0`),
    // At most one live payment per order, so a second "pay" can never charge twice
    uniqueIndex("payments_order_live_uq").on(t.orderId).where(sql`${t.status} in ('pending', 'succeeded', 'partially_refunded')`),
  ],
);

/** Every webhook we accepted, once (provider_event_id is unique). */
export const paymentEvents = pgTable(
  "payment_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "cascade" }),
    providerEventId: text("provider_event_id").notNull().unique(),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payment_events_payment_idx").on(t.paymentId, t.receivedAt)],
);

export const refunds = pgTable(
  "refunds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "restrict" }),
    amount: integer("amount").notNull(),
    currency: text("currency").notNull().default("THB"),
    status: text("status", { enum: REFUND_STATUSES }).notNull().default("requested"),
    reason: text("reason").notNull(),
    providerRef: text("provider_ref"),
    /** The store part refunded (cancel or return); null for a whole-order auto refund. */
    sellerOrderId: uuid("seller_order_id").references(() => sellerOrders.id, { onDelete: "cascade" }),
    returnId: uuid("return_id").references(() => returns.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    check("refunds_status_chk", sql`${t.status} in ('requested', 'approved', 'succeeded', 'rejected')`),
    check("refunds_amount_chk", sql`${t.amount} > 0`),
    index("refunds_payment_idx").on(t.paymentId),
    index("refunds_seller_order_idx").on(t.sellerOrderId),
  ],
);
