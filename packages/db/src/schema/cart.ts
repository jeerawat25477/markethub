import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { productVariants } from "./catalog";
import { timestamps } from "./columns";

/** Most of one variant a cart line may hold (also capped by stock at write time). */
export const MAX_LINE_QUANTITY = 10;

/**
 * One cart per signed-in user, or one per guest browser. A guest is identified by a
 * random token kept in an httpOnly cookie; only its SHA-256 is stored here.
 */
export const carts = pgTable(
  "carts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    guestTokenHash: text("guest_token_hash").unique(),
    /** Coupon code per store id (Phase 5B); applied when the store's items qualify. */
    coupons: jsonb("coupons").$type<Record<string, string>>().notNull().default({}),
    /** Guest carts only: removed by the worker after this time. */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("carts_owner_chk", sql`(${t.userId} is null) <> (${t.guestTokenHash} is null)`),
    index("carts_guest_expiry_idx").on(t.expiresAt).where(sql`${t.guestTokenHash} is not null`),
  ],
);

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    /** Unit price (satang) the shopper last saw; a different current price is flagged. */
    priceSeenAmount: integer("price_seen_amount").notNull(),
    currency: text("currency").notNull().default("THB"),
    ...timestamps,
  },
  (t) => [
    check("cart_items_quantity_chk", sql`${t.quantity} between 1 and ${sql.raw(String(MAX_LINE_QUANTITY))}`),
    check("cart_items_price_chk", sql`${t.priceSeenAmount} > 0`),
    // One line per variant: adding again raises the quantity (also during guest → member merge)
    unique("cart_items_cart_variant_uq").on(t.cartId, t.variantId),
  ],
);

/** One wishlist per user for now; the table allows named lists later. */
export const wishlists = pgTable("wishlists", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  ...timestamps,
});

export const wishlistItems = pgTable(
  "wishlist_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    wishlistId: uuid("wishlist_id")
      .notNull()
      .references(() => wishlists.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("wishlist_items_list_variant_uq").on(t.wishlistId, t.variantId), index("wishlist_items_list_idx").on(t.wishlistId, t.createdAt)],
);
