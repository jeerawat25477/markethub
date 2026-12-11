import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { timestamps } from "./columns";
import { mediaAssets } from "./media";


export const STORE_STATUSES = ["active", "suspended"] as const;

export const stores = pgTable(
  "stores",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description"),
    status: text("status", { enum: STORE_STATUSES }).notNull().default("active"),
    // Seller onboarding (Phase 5) links stores to users; seed stores have no owner.
    ownerUserId: text("owner_user_id").references(() => user.id, { onDelete: "set null" }),
    logoMediaId: uuid("logo_media_id").references((): AnyPgColumn => mediaAssets.id, { onDelete: "set null" }),
    shippingPolicy: text("shipping_policy"),
    returnPolicy: text("return_policy"),
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
    /** Set by an admin when the store is suspended (Phase 7A); cleared on reinstate. */
    suspendedReason: text("suspended_reason"),
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("stores_status_chk", sql`${t.status} in ('active', 'suspended')`),
    check("stores_suspended_chk", sql`(${t.status} = 'suspended') = (${t.suspendedReason} is not null)`),
  ],
);

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    parentId: uuid("parent_id").references((): AnyPgColumn => categories.id, { onDelete: "restrict" }),
    slug: text("slug").notNull().unique(),
    nameTh: text("name_th").notNull(),
    nameEn: text("name_en").notNull(),
    icon: text("icon"),
    sortOrder: integer("sort_order").notNull().default(0),
    /** Shown in the home page's popular categories, by popular_position (Phase 7B). */
    isPopular: boolean("is_popular").notNull().default(false),
    popularPosition: integer("popular_position").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("categories_parent_idx").on(t.parentId, t.sortOrder)],
);

export const brands = pgTable("brands", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  ...timestamps,
});

/** Product properties. Variant axes (colour, size) appear in product_variants.options by `code`. */
export const attributes = pgTable("attributes", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  nameTh: text("name_th").notNull(),
  nameEn: text("name_en").notNull(),
  isVariantAxis: boolean("is_variant_axis").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const PRODUCT_STATUSES = ["draft", "pending_review", "active", "rejected", "archived"] as const;

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    brandId: uuid("brand_id").references(() => brands.id, { onDelete: "set null" }),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    status: text("status", { enum: PRODUCT_STATUSES }).notNull().default("draft"),
    isFeatured: boolean("is_featured").notNull().default(false),
    /** Average rating × 100 (0–500). Maintained by the review module (Phase 6). */
    ratingAvg: integer("rating_avg").notNull().default(0),
    ratingCount: integer("rating_count").notNull().default(0),
    /** Units sold. Maintained by the order module (Phase 4). */
    soldCount: integer("sold_count").notNull().default(0),
    /** Lower-cased title + brand + SKUs + category names; matched with ILIKE on a trigram index (ADR-012). */
    searchText: text("search_text").notNull().default(""),
    /** Admin review (Phase 7A, ADR-045): why it was rejected or taken down, and who decided. */
    rejectReason: text("reject_reason"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    check(
      "products_status_chk",
      sql`${t.status} in ('draft', 'pending_review', 'active', 'rejected', 'archived')`,
    ),
    check("products_rating_chk", sql`${t.ratingAvg} between 0 and 500 and ${t.ratingCount} >= 0`),
    check("products_sold_chk", sql`${t.soldCount} >= 0`),
    check("products_reject_chk", sql`${t.status} <> 'rejected' or ${t.rejectReason} is not null`),
    index("products_review_queue_idx").on(t.status, t.submittedAt),
    index("products_search_trgm_idx").using("gin", sql`${t.searchText} gin_trgm_ops`),
    index("products_category_idx").on(t.status, t.categoryId),
    index("products_newest_idx").on(t.status, t.createdAt),
    index("products_best_selling_idx").on(t.status, t.soldCount),
    index("products_store_idx").on(t.storeId),
  ],
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sku: text("sku").notNull().unique(),
    /** Variant-axis values keyed by attribute code, e.g. {"color":"แดง","size":"M"}. */
    options: jsonb("options").$type<Record<string, string>>().notNull().default({}),
    /** Selling price in minor units (satang). */
    priceAmount: integer("price_amount").notNull(),
    /** Optional "was" price shown struck through; must be above priceAmount. */
    compareAtAmount: integer("compare_at_amount"),
    currency: text("currency").notNull().default("THB"),
    isDefault: boolean("is_default").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    check("product_variants_price_chk", sql`${t.priceAmount} > 0`),
    check(
      "product_variants_compare_chk",
      sql`${t.compareAtAmount} is null or ${t.compareAtAmount} > ${t.priceAmount}`,
    ),
    index("product_variants_product_idx").on(t.productId, t.position),
    index("product_variants_price_idx").on(t.priceAmount),
  ],
);

export const productImages = pgTable(
  "product_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id").references(() => productVariants.id, { onDelete: "cascade" }),
    mediaAssetId: uuid("media_asset_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "restrict" }),
    alt: text("alt").notNull().default(""),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("product_images_product_idx").on(t.productId, t.position)],
);

/** Specification rows shown on the product page (material, weight, warranty…). */
export const productAttributeValues = pgTable(
  "product_attribute_values",
  {
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    attributeId: uuid("attribute_id")
      .notNull()
      .references(() => attributes.id, { onDelete: "restrict" }),
    value: text("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.productId, t.attributeId] })],
);

/** Stock per variant. available = on_hand − reserved; reservations arrive in Phase 4. */
export const inventory = pgTable(
  "inventory",
  {
    variantId: uuid("variant_id")
      .primaryKey()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    onHand: integer("on_hand").notNull().default(0),
    reserved: integer("reserved").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
    updatedAt: timestamps.updatedAt,
  },
  (t) => [
    check("inventory_on_hand_chk", sql`${t.onHand} >= 0`),
    check("inventory_reserved_chk", sql`${t.reserved} >= 0 and ${t.reserved} <= ${t.onHand}`),
    check("inventory_threshold_chk", sql`${t.lowStockThreshold} >= 0`),
  ],
);

/** Homepage hero slides. Managed by Admin in Phase 7; seeded until then. */
export const banners = pgTable(
  "banners",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    mediaAssetId: uuid("media_asset_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "restrict" }),
    titleTh: text("title_th").notNull(),
    titleEn: text("title_en").notNull(),
    subtitleTh: text("subtitle_th"),
    subtitleEn: text("subtitle_en"),
    href: text("href").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [check("banners_window_chk", sql`${t.endsAt} is null or ${t.endsAt} > ${t.startsAt}`)],
);

/** Time-boxed price for one variant. The API rejects deal prices at or above the variant price. */
export const flashDeals = pgTable(
  "flash_deals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    dealAmount: integer("deal_amount").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    /** The admin who scheduled it (null for seed data). Windows of one variant never overlap (checked under a variant lock). */
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    check("flash_deals_amount_chk", sql`${t.dealAmount} > 0`),
    check("flash_deals_window_chk", sql`${t.endsAt} > ${t.startsAt}`),
    index("flash_deals_active_idx").on(t.endsAt, t.startsAt),
    unique("flash_deals_variant_window_uq").on(t.variantId, t.startsAt),
  ],
);
