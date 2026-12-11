import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";

export const NOTIFICATION_TYPES = ["order.new", "stock.low", "order.cancelled", "return.requested", "return.shipped_back", "product.approved", "product.rejected", "store.suspended", "store.reinstated", "payout.recorded", "coupon.disabled", "flash_deal.scheduled"] as const;

/** In-app notices (the bell). `data` holds what the message needs; `link` is a site path. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text("type", { enum: NOTIFICATION_TYPES }).notNull(),
    data: jsonb("data").$type<Record<string, string | number>>().notNull().default({}),
    link: text("link"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("notifications_type_chk", sql`${t.type} in ('order.new', 'stock.low', 'order.cancelled', 'return.requested', 'return.shipped_back', 'product.approved', 'product.rejected', 'store.suspended', 'store.reinstated', 'payout.recorded', 'coupon.disabled', 'flash_deal.scheduled')`),
    index("notifications_user_idx").on(t.userId, t.createdAt),
    index("notifications_unread_idx").on(t.userId).where(sql`${t.readAt} is null`),
  ],
);
