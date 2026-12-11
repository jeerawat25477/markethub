import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { addresses } from "./account";
import { user } from "./auth";
import { MAX_LINE_QUANTITY } from "./cart";
import { productVariants, stores } from "./catalog";
import { timestamps } from "./columns";

/** Allowed values; the transitions between them live in `apps/api/src/modules/orders/state.ts`. */
export const ORDER_STATUSES = ["pending_payment", "paid", "processing", "completed", "cancelled"] as const;
export const FULFILLMENT_STATUSES = ["unfulfilled", "packed", "shipped", "delivered", "cancelled"] as const;
export const CANCELLED_BY = ["customer", "seller"] as const;
export const SHIPPING_CODES = ["standard", "express"] as const;
export const CHECKOUT_SOURCES = ["cart", "buy_now"] as const;

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

/**
 * Shipping options per store. A row with no store is the marketplace default used by
 * every store that has no row of its own (editable by Admin in Phase 7).
 */
export const shippingMethods = pgTable(
  "shipping_methods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id").references(() => stores.id, { onDelete: "cascade" }),
    code: text("code", { enum: SHIPPING_CODES }).notNull(),
    nameTh: text("name_th").notNull(),
    nameEn: text("name_en").notNull(),
    feeAmount: integer("fee_amount").notNull(),
    /** Store subtotal (after item discounts) at which this method becomes free; null = never. */
    freeThresholdAmount: integer("free_threshold_amount"),
    currency: text("currency").notNull().default("THB"),
    etaDaysMin: integer("eta_days_min").notNull(),
    etaDaysMax: integer("eta_days_max").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    unique("shipping_methods_store_code_uq").on(t.storeId, t.code).nullsNotDistinct(),
    check("shipping_methods_code_chk", sql`${t.code} in (${inList(SHIPPING_CODES)})`),
    check("shipping_methods_fee_chk", sql`${t.feeAmount} >= 0 and coalesce(${t.freeThresholdAmount}, 0) >= 0`),
    check("shipping_methods_eta_chk", sql`${t.etaDaysMin} >= 0 and ${t.etaDaysMax} >= ${t.etaDaysMin}`),
  ],
);

/**
 * What the shopper is about to buy: the whole cart, or one variant via Buy Now (which
 * leaves the cart alone). Prices are never stored here; they are quoted from the DB.
 */
export const checkoutSessions = pgTable(
  "checkout_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    source: text("source", { enum: CHECKOUT_SOURCES }).notNull(),
    buyNowVariantId: uuid("buy_now_variant_id").references(() => productVariants.id, { onDelete: "cascade" }),
    buyNowQuantity: integer("buy_now_quantity"),
    addressId: uuid("address_id").references(() => addresses.id, { onDelete: "set null" }),
    /** Chosen shipping code per store id. */
    shipping: jsonb("shipping").$type<Record<string, (typeof SHIPPING_CODES)[number]>>().notNull().default({}),
    /** Coupon code per store id (Phase 5B); checked again on every quote. */
    coupons: jsonb("coupons").$type<Record<string, string>>().notNull().default({}),
    status: text("status", { enum: ["open", "completed"] }).notNull().default("open"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [
    check("checkout_sessions_source_chk", sql`${t.source} in (${inList(CHECKOUT_SOURCES)})`),
    check("checkout_sessions_status_chk", sql`${t.status} in ('open', 'completed')`),
    check(
      "checkout_sessions_buy_now_chk",
      sql`(${t.source} = 'buy_now') = (${t.buyNowVariantId} is not null and ${t.buyNowQuantity} between 1 and ${sql.raw(String(MAX_LINE_QUANTITY))})`,
    ),
    index("checkout_sessions_user_idx").on(t.userId, t.createdAt),
  ],
);

/** Address as it was when the order was placed (shape: `OrderAddress` in @repo/contracts). */
export type AddressSnapshot = {
  recipientName: string;
  phone: string;
  line1: string;
  line2: string | null;
  area: { subdistrictId: number; postalCode: string } & Record<string, unknown>;
};

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    number: text("number").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    status: text("status", { enum: ORDER_STATUSES }).notNull().default("pending_payment"),
    /** Bought from the cart (its lines are removed once paid) or with Buy Now. */
    source: text("source", { enum: CHECKOUT_SOURCES }).notNull(),
    currency: text("currency").notNull().default("THB"),
    subtotalAmount: integer("subtotal_amount").notNull(),
    discountAmount: integer("discount_amount").notNull(),
    shippingAmount: integer("shipping_amount").notNull(),
    /** VAT 7% already included in total_amount (shown separately). */
    vatAmount: integer("vat_amount").notNull(),
    totalAmount: integer("total_amount").notNull(),
    shippingAddress: jsonb("shipping_address").$type<AddressSnapshot>().notNull(),
    /** Stock is held until this time; after it the reservation is released. */
    paymentExpiresAt: timestamp("payment_expires_at", { withTimezone: true }).notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    ...timestamps,
  },
  (t) => [
    check("orders_status_chk", sql`${t.status} in (${inList(ORDER_STATUSES)})`),
    check("orders_source_chk", sql`${t.source} in (${inList(CHECKOUT_SOURCES)})`),
    check(
      "orders_amounts_chk",
      sql`${t.subtotalAmount} >= 0 and ${t.discountAmount} >= 0 and ${t.shippingAmount} >= 0 and ${t.vatAmount} >= 0 and ${t.totalAmount} >= 0`,
    ),
    check("orders_total_chk", sql`${t.totalAmount} = ${t.subtotalAmount} - ${t.discountAmount} + ${t.shippingAmount}`),
    index("orders_user_idx").on(t.userId, t.createdAt),
    index("orders_pending_idx").on(t.paymentExpiresAt).where(sql`${t.status} = 'pending_payment'`),
  ],
);

export type ShippingSnapshot = { code: (typeof SHIPPING_CODES)[number]; nameTh: string; nameEn: string; etaDaysMin: number; etaDaysMax: number };

/** The part of an order one store fulfils. */
export const sellerOrders = pgTable(
  "seller_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    storeName: text("store_name").notNull(),
    fulfillmentStatus: text("fulfillment_status", { enum: FULFILLMENT_STATUSES }).notNull().default("unfulfilled"),
    shippingMethod: jsonb("shipping_method").$type<ShippingSnapshot>().notNull(),
    subtotalAmount: integer("subtotal_amount").notNull(),
    discountAmount: integer("discount_amount").notNull(),
    shippingAmount: integer("shipping_amount").notNull(),
    vatAmount: integer("vat_amount").notNull(),
    totalAmount: integer("total_amount").notNull(),
    /** The store coupon used, if any; its amount is part of discount_amount. */
    couponCode: text("coupon_code"),
    couponAmount: integer("coupon_amount").notNull().default(0),
    packedAt: timestamp("packed_at", { withTimezone: true }),
    shippedAt: timestamp("shipped_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    /** Platform fee: rate (basis points) and amount fixed when the order was placed (ADR-040). */
    commissionBps: integer("commission_bps").notNull().default(0),
    commissionAmount: integer("commission_amount").notNull().default(0),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledBy: text("cancelled_by", { enum: CANCELLED_BY }),
    cancelReason: text("cancel_reason"),
    /** When the store's money moved from pending to available in the ledger (ADR-041). */
    releasedAt: timestamp("released_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    unique("seller_orders_order_store_uq").on(t.orderId, t.storeId),
    index("seller_orders_store_idx").on(t.storeId, t.createdAt),
    check("seller_orders_fulfillment_chk", sql`${t.fulfillmentStatus} in (${inList(FULFILLMENT_STATUSES)})`),
    check("seller_orders_total_chk", sql`${t.totalAmount} = ${t.subtotalAmount} - ${t.discountAmount} + ${t.shippingAmount}`),
    check("seller_orders_amounts_chk", sql`${t.discountAmount} >= 0 and ${t.shippingAmount} >= 0 and ${t.vatAmount} >= 0`),
    check(
      "seller_orders_coupon_chk",
      sql`${t.couponAmount} >= 0 and ${t.couponAmount} <= ${t.discountAmount} and (${t.couponAmount} = 0 or ${t.couponCode} is not null)`,
    ),
    index("seller_orders_fulfillment_idx").on(t.storeId, t.fulfillmentStatus, t.createdAt),
    check(
      "seller_orders_commission_chk",
      sql`${t.commissionBps} between 0 and 10000 and ${t.commissionAmount} >= 0 and ${t.commissionAmount} <= ${t.subtotalAmount} - ${t.discountAmount}`,
    ),
    check(
      "seller_orders_cancel_chk",
      sql`(${t.fulfillmentStatus} = 'cancelled') = (${t.cancelledAt} is not null and ${t.cancelledBy} in (${inList(CANCELLED_BY)}) and ${t.cancelReason} is not null)`,
    ),
    index("seller_orders_release_idx").on(t.deliveredAt).where(sql`${t.releasedAt} is null and ${t.deliveredAt} is not null`),
  ],
);

/** A line as sold: names, SKU, options and money are copied so later catalog edits never change it. */
export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sellerOrderId: uuid("seller_order_id")
      .notNull()
      .references(() => sellerOrders.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
    productSlug: text("product_slug").notNull(),
    productTitle: text("product_title").notNull(),
    sku: text("sku").notNull(),
    options: jsonb("options").$type<{ name: string; nameEn: string; value: string }[]>().notNull(),
    imageKey: text("image_key"),
    regularUnitAmount: integer("regular_unit_amount").notNull(),
    unitAmount: integer("unit_amount").notNull(),
    quantity: integer("quantity").notNull(),
    /** (regular − unit) × quantity */
    discountAmount: integer("discount_amount").notNull(),
    lineTotalAmount: integer("line_total_amount").notNull(),
    /** This line's share of the store's included VAT. */
    vatAmount: integer("vat_amount").notNull(),
    /** This line's share of the store coupon; the line was paid line_total − coupon. */
    couponAmount: integer("coupon_amount").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("order_items_seller_order_idx").on(t.sellerOrderId),
    check("order_items_quantity_chk", sql`${t.quantity} between 1 and ${sql.raw(String(MAX_LINE_QUANTITY))}`),
    check("order_items_price_chk", sql`${t.unitAmount} > 0 and ${t.regularUnitAmount} >= ${t.unitAmount}`),
    check("order_items_line_chk", sql`${t.lineTotalAmount} = ${t.unitAmount} * ${t.quantity} and ${t.discountAmount} = (${t.regularUnitAmount} - ${t.unitAmount}) * ${t.quantity}`),
    check("order_items_vat_chk", sql`${t.vatAmount} >= 0`),
    check("order_items_coupon_chk", sql`${t.couponAmount} >= 0 and ${t.couponAmount} <= ${t.lineTotalAmount}`),
  ],
);

