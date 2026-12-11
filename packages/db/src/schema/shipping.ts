import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./columns";
import { orderItems, sellerOrders } from "./orders";

export const CARRIERS = ["thailand_post", "kerry", "flash", "jt", "other"] as const;
export const SHIPMENT_STATUSES = ["shipped", "delivered"] as const;
export const DELIVERED_BY = ["customer", "auto"] as const;

/** A parcel. One per seller order for now (Phase 5B); it carries every line of that seller order. */
export const shipments = pgTable(
  "shipments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sellerOrderId: uuid("seller_order_id")
      .notNull()
      .unique()
      .references(() => sellerOrders.id, { onDelete: "cascade" }),
    carrier: text("carrier", { enum: CARRIERS }).notNull(),
    trackingNumber: text("tracking_number").notNull(),
    status: text("status", { enum: SHIPMENT_STATUSES }).notNull().default("shipped"),
    shippedAt: timestamp("shipped_at", { withTimezone: true }).notNull().defaultNow(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    deliveredBy: text("delivered_by", { enum: DELIVERED_BY }),
    ...timestamps,
  },
  (t) => [
    check("shipments_carrier_chk", sql`${t.carrier} in ('thailand_post', 'kerry', 'flash', 'jt', 'other')`),
    check("shipments_status_chk", sql`${t.status} in ('shipped', 'delivered')`),
    check("shipments_tracking_chk", sql`${t.trackingNumber} ~ '^[A-Za-z0-9-]{6,40}$'`),
    check(
      "shipments_delivered_chk",
      sql`(${t.status} = 'delivered') = (${t.deliveredAt} is not null and ${t.deliveredBy} in ('customer', 'auto'))`,
    ),
    index("shipments_in_transit_idx").on(t.shippedAt).where(sql`${t.status} = 'shipped'`),
  ],
);

export const shipmentItems = pgTable(
  "shipment_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shipmentId: uuid("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    orderItemId: uuid("order_item_id")
      .notNull()
      .references(() => orderItems.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
  },
  (t) => [index("shipment_items_shipment_idx").on(t.shipmentId), check("shipment_items_quantity_chk", sql`${t.quantity} >= 1`)],
);
