import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { products } from "./catalog";
import { timestamps } from "./columns";
import { orderItems } from "./orders";

export const REVIEW_STATUSES = ["visible", "hidden"] as const;

/**
 * A buyer's review of a line they received (one per order item, ADR-044). products.rating_avg
 * and rating_count are recomputed from the visible reviews whenever one changes.
 */
export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    orderItemId: uuid("order_item_id")
      .notNull()
      .unique()
      .references(() => orderItems.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    body: text("body").notNull(),
    sellerReply: text("seller_reply"),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    status: text("status", { enum: REVIEW_STATUSES }).notNull().default("visible"),
    /** Set when an admin hides the review (Phase 7A); cleared when shown again. */
    hiddenReason: text("hidden_reason"),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    hiddenBy: text("hidden_by").references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    check("reviews_rating_chk", sql`${t.rating} between 1 and 5`),
    check("reviews_body_chk", sql`char_length(${t.body}) <= 2000`),
    check("reviews_status_chk", sql`${t.status} in ('visible', 'hidden')`),
    check("reviews_hidden_chk", sql`(${t.status} = 'hidden') = (${t.hiddenReason} is not null)`),
    check("reviews_reply_chk", sql`(${t.sellerReply} is null) = (${t.repliedAt} is null)`),
    index("reviews_product_idx").on(t.productId, t.createdAt),
    index("reviews_user_idx").on(t.userId, t.createdAt),
    index("reviews_status_idx").on(t.status, t.createdAt),
  ],
);
