import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { stores } from "./catalog";
import { timestamps } from "./columns";

export const APPLICATION_STATUSES = ["pending", "approved", "rejected"] as const;
export const BUSINESS_TYPES = ["individual", "company"] as const;
export const STORE_MEMBER_ROLES = ["owner", "staff"] as const;
export const IMPORT_STATUSES = ["queued", "processing", "completed", "failed"] as const;
/** Store slugs: lowercase letters, digits and dashes. Shared with contracts. */
export const STORE_SLUG_PATTERN = "^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$";

/** A request to open a store. An admin approves (creates the store) or rejects it with a reason. */
export const sellerApplications = pgTable(
  "seller_applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    storeName: text("store_name").notNull(),
    storeSlug: text("store_slug").notNull(),
    description: text("description").notNull().default(""),
    contactPhone: text("contact_phone").notNull(),
    businessType: text("business_type", { enum: BUSINESS_TYPES }).notNull(),
    status: text("status", { enum: APPLICATION_STATUSES }).notNull().default("pending"),
    reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    rejectReason: text("reject_reason"),
    /** The store created on approval. */
    storeId: uuid("store_id").references(() => stores.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    check("seller_applications_status_chk", sql`${t.status} in ('pending', 'approved', 'rejected')`),
    check("seller_applications_business_chk", sql`${t.businessType} in ('individual', 'company')`),
    check("seller_applications_slug_chk", sql`${t.storeSlug} ~ '^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$'`),
    check("seller_applications_reject_chk", sql`${t.status} <> 'rejected' or ${t.rejectReason} is not null`),
    // One open request per user, and one open request per wanted slug
    uniqueIndex("seller_applications_one_pending_uq").on(t.userId).where(sql`${t.status} = 'pending'`),
    uniqueIndex("seller_applications_pending_slug_uq").on(t.storeSlug).where(sql`${t.status} = 'pending'`),
    index("seller_applications_status_idx").on(t.status, t.createdAt),
  ],
);

/** Who may run a store. One store per user for now (unique user_id). */
export const storeMembers = pgTable(
  "store_members",
  {
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role", { enum: STORE_MEMBER_ROLES }).notNull().default("owner"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.storeId, t.userId] }),
    uniqueIndex("store_members_user_uq").on(t.userId),
    check("store_members_role_chk", sql`${t.role} in ('owner', 'staff')`),
  ],
);

export type ImportError = { row: number; column: string | null; message: string };

/** A CSV product import, run by the worker; keeps per-row errors for the report. */
export const productImports = pgTable(
  "product_imports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    fileKey: text("file_key").notNull(),
    fileName: text("file_name").notNull(),
    status: text("status", { enum: IMPORT_STATUSES }).notNull().default("queued"),
    totalRows: integer("total_rows").notNull().default(0),
    createdCount: integer("created_count").notNull().default(0),
    updatedCount: integer("updated_count").notNull().default(0),
    errorCount: integer("error_count").notNull().default(0),
    errors: jsonb("errors").$type<ImportError[]>().notNull().default([]),
    failureReason: text("failure_reason"),
    ...timestamps,
  },
  (t) => [
    check("product_imports_status_chk", sql`${t.status} in ('queued', 'processing', 'completed', 'failed')`),
    check("product_imports_counts_chk", sql`${t.totalRows} >= 0 and ${t.createdCount} >= 0 and ${t.updatedCount} >= 0 and ${t.errorCount} >= 0`),
    index("product_imports_store_idx").on(t.storeId, t.createdAt),
  ],
);
