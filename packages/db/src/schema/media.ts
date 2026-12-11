import { sql } from "drizzle-orm";
import { type AnyPgColumn, check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { stores } from "./catalog";

export const MEDIA_STATUSES = ["pending", "ready", "failed"] as const;

/**
 * Every file stored in object storage (R2 / RustFS). Keys under `public/` are world-readable.
 * Seller uploads start `pending`; the worker reads the size and writes a WebP thumbnail.
 */
export const mediaAssets = pgTable(
  "media_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storageKey: text("storage_key").notNull().unique(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
    status: text("status", { enum: MEDIA_STATUSES }).notNull().default("ready"),
    thumbKey: text("thumb_key"),
    /** The store that owns the file (seller uploads); null for platform files. */
    storeId: uuid("store_id").references((): AnyPgColumn => stores.id, { onDelete: "set null" }),
    uploadedBy: text("uploaded_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("media_assets_size_chk", sql`${t.sizeBytes} > 0`),
    check("media_assets_status_chk", sql`${t.status} in ('pending', 'ready', 'failed')`),
    index("media_assets_store_idx").on(t.storeId),
  ],
);
