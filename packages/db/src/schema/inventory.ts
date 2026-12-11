import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { productVariants } from "./catalog";
import { orders } from "./orders";

export const RESERVATION_STATUSES = ["active", "committed", "released"] as const;
export const MOVEMENT_REASONS = ["initial", "reserve", "release", "sale", "adjust", "import", "cancel", "return"] as const;

/** Stock held for an unpaid order. Released by the worker after `expires_at`. */
export const stockReservations = pgTable(
  "stock_reservations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "restrict" }),
    quantity: integer("quantity").notNull(),
    status: text("status", { enum: RESERVATION_STATUSES }).notNull().default("active"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check("stock_reservations_quantity_chk", sql`${t.quantity} > 0`),
    check("stock_reservations_status_chk", sql`${t.status} in ('active', 'committed', 'released')`),
    index("stock_reservations_order_idx").on(t.orderId),
    index("stock_reservations_expiry_idx").on(t.expiresAt).where(sql`${t.status} = 'active'`),
  ],
);

/**
 * Append-only history of every stock change. For each variant
 * sum(delta_on_hand) = inventory.on_hand and sum(delta_reserved) = inventory.reserved.
 */
export const inventoryMovements = pgTable(
  "inventory_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    deltaOnHand: integer("delta_on_hand").notNull().default(0),
    deltaReserved: integer("delta_reserved").notNull().default(0),
    reason: text("reason", { enum: MOVEMENT_REASONS }).notNull(),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("inventory_movements_reason_chk", sql`${t.reason} in ('initial', 'reserve', 'release', 'sale', 'adjust', 'import', 'cancel', 'return')`),
    check("inventory_movements_delta_chk", sql`${t.deltaOnHand} <> 0 or ${t.deltaReserved} <> 0`),
    index("inventory_movements_variant_idx").on(t.variantId, t.createdAt),
    index("inventory_movements_order_idx").on(t.orderId),
  ],
);
