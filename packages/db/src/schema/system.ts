import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";

/**
 * Remembers the response to a request sent with an `Idempotency-Key`, so a retry or a
 * double click returns the first result instead of doing the work again.
 */
export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    scope: text("scope").notNull(),
    key: text("key").notNull(),
    requestHash: text("request_hash").notNull(),
    /** Null while the first request is still running. */
    responseStatus: integer("response_status"),
    responseBody: jsonb("response_body"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("idempotency_keys_user_scope_key_uq").on(t.userId, t.scope, t.key), index("idempotency_keys_created_idx").on(t.createdAt)],
);

/** Who did what, append-only. Written from Phase 4 (automatic refunds); viewed by Admin in Phase 7. */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorType: text("actor_type", { enum: ["user", "system"] }).notNull(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id").notNull(),
    data: jsonb("data").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_logs_entity_idx").on(t.entity, t.entityId, t.createdAt), index("audit_logs_created_idx").on(t.createdAt)],
);

/**
 * Marketplace settings an admin may change (Phase 7B, ADR-050). One row (id = 1); while it
 * is missing the code defaults apply (`packages/db/src/settings.ts`).
 */
export const platformSettings = pgTable(
  "platform_settings",
  {
    id: integer("id").primaryKey().default(1),
    /** Platform fee in basis points of a store's items after discounts (500 = 5%). */
    commissionBps: integer("commission_bps").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [check("platform_settings_single_chk", sql`${t.id} = 1`), check("platform_settings_commission_chk", sql`${t.commissionBps} between 0 and 5000`)],
);

export const HOME_SECTION_KEYS = ["banners", "categories", "flash_deals", "featured", "best_sellers", "new_arrivals"] as const;

/** Order and visibility of the home page's built-in sections; a missing key = shown, default order. */
export const homeSections = pgTable(
  "home_sections",
  {
    key: text("key", { enum: HOME_SECTION_KEYS }).primaryKey(),
    isEnabled: boolean("is_enabled").notNull().default(true),
    position: integer("position").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("home_sections_key_chk", sql`${t.key} in ('banners', 'categories', 'flash_deals', 'featured', 'best_sellers', 'new_arrivals')`)],
);
