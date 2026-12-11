import { Type as T, type Static } from "@sinclair/typebox";
import { PhoneNumber } from "./account";
import { LocalizedText, MoneyDto } from "./catalog";

/**
 * Seller Center: the signed-in seller's own store, products, variants and stock.
 * Amounts are integer satang; the web converts baht input before sending.
 */

const Text = (maxLength: number, minLength = 1) => T.String({ minLength, maxLength, pattern: "\\S" });
const Nullable = <S extends Parameters<typeof T.Union>[0][number]>(s: S) => T.Union([s, T.Null()]);

// ---- Store ----

export const SellerStoreDto = T.Object({
  id: T.String(),
  slug: T.String(),
  name: T.String(),
  description: T.String(),
  status: T.Union([T.Literal("active"), T.Literal("suspended")]),
  logo: Nullable(T.Object({ url: T.String() })),
  shippingPolicy: T.String(),
  returnPolicy: T.String(),
  contactEmail: T.String(),
  contactPhone: T.String(),
});
export type SellerStoreDto = Static<typeof SellerStoreDto>;

export const UpdateStoreBody = T.Object({
  name: T.Optional(Text(60, 2)),
  description: T.Optional(T.String({ maxLength: 1000 })),
  shippingPolicy: T.Optional(T.String({ maxLength: 2000 })),
  returnPolicy: T.Optional(T.String({ maxLength: 2000 })),
  contactEmail: T.Optional(T.Union([T.String({ format: "email", maxLength: 200 }), T.Literal("")])),
  contactPhone: T.Optional(T.Union([PhoneNumber, T.Literal("")])),
});
export type UpdateStoreBody = Static<typeof UpdateStoreBody>;

// ---- Lookups for the product form ----

export const SellerMetaDto = T.Object({
  /** Leaf categories (products go in a leaf), with the parent's name for grouping. */
  categories: T.Array(T.Object({ id: T.String(), name: LocalizedText, parent: LocalizedText })),
  brands: T.Array(T.Object({ id: T.String(), name: T.String() })),
  attributes: T.Array(T.Object({ id: T.String(), code: T.String(), name: LocalizedText, isVariantAxis: T.Boolean() })),
});
export type SellerMetaDto = Static<typeof SellerMetaDto>;

// ---- Products ----

export const SellerProductStatus = T.Union([T.Literal("draft"), T.Literal("active"), T.Literal("archived"), T.Literal("pending_review"), T.Literal("rejected")]);
export type SellerProductStatus = Static<typeof SellerProductStatus>;

/** Why a product cannot be published yet. */
export const PublishIssue = T.Union([T.Literal("no_variant"), T.Literal("no_image"), T.Literal("store_suspended")]);
export type PublishIssue = Static<typeof PublishIssue>;

export const SellerProductListQuery = T.Object({
  q: T.Optional(T.String({ maxLength: 100 })),
  status: T.Optional(SellerProductStatus),
  page: T.Optional(T.Number({ minimum: 1, maximum: 1000 })),
});

export const SellerProductSummary = T.Object({
  id: T.String(),
  slug: T.String(),
  title: T.String(),
  status: SellerProductStatus,
  image: Nullable(T.String()),
  variantCount: T.Integer(),
  priceMin: Nullable(MoneyDto),
  available: T.Integer(),
  lowStock: T.Boolean(),
  updatedAt: T.String(),
});
export type SellerProductSummary = Static<typeof SellerProductSummary>;

export const SellerProductList = T.Object({
  items: T.Array(SellerProductSummary),
  page: T.Integer(),
  pageCount: T.Integer(),
  total: T.Integer(),
});
export type SellerProductList = Static<typeof SellerProductList>;

export const CreateProductBody = T.Object({
  title: Text(200, 3),
  description: T.String({ maxLength: 5000 }),
  categoryId: T.String({ format: "uuid" }),
  brandId: Nullable(T.String({ format: "uuid" })),
});
export type CreateProductBody = Static<typeof CreateProductBody>;

export const ProductAttributeInput = T.Object({ attributeId: T.String({ format: "uuid" }), value: Text(200) });

export const UpdateProductBody = T.Object({
  title: T.Optional(Text(200, 3)),
  description: T.Optional(T.String({ maxLength: 5000 })),
  categoryId: T.Optional(T.String({ format: "uuid" })),
  brandId: T.Optional(Nullable(T.String({ format: "uuid" }))),
  /** Replaces the specification list. */
  attributes: T.Optional(T.Array(ProductAttributeInput, { maxItems: 20 })),
});
export type UpdateProductBody = Static<typeof UpdateProductBody>;

export const SellerVariantDto = T.Object({
  id: T.String(),
  sku: T.String(),
  options: T.Record(T.String(), T.String()),
  price: MoneyDto,
  compareAt: Nullable(MoneyDto),
  isActive: T.Boolean(),
  onHand: T.Integer(),
  reserved: T.Integer(),
  available: T.Integer(),
  lowStockThreshold: T.Integer(),
});
export type SellerVariantDto = Static<typeof SellerVariantDto>;

export const SellerImageDto = T.Object({
  id: T.String(),
  url: T.String(),
  thumbUrl: Nullable(T.String()),
  alt: T.String(),
  status: T.Union([T.Literal("pending"), T.Literal("ready"), T.Literal("failed")]),
  position: T.Integer(),
});
export type SellerImageDto = Static<typeof SellerImageDto>;

export const SellerProductDetail = T.Object({
  id: T.String(),
  slug: T.String(),
  title: T.String(),
  description: T.String(),
  status: SellerProductStatus,
  categoryId: T.String(),
  brandId: Nullable(T.String()),
  attributes: T.Array(T.Object({ attributeId: T.String(), value: T.String() })),
  variants: T.Array(SellerVariantDto),
  images: T.Array(SellerImageDto),
  /** Why an admin rejected or took it down; only while status is "rejected". */
  rejectReason: Nullable(T.String()),
  submittedAt: Nullable(T.String()),
  publishIssues: T.Array(PublishIssue),
  updatedAt: T.String(),
});
export type SellerProductDetail = Static<typeof SellerProductDetail>;

export const ProductIdParams = T.Object({ id: T.String({ format: "uuid" }) });
export const ImageIdParams = T.Object({ id: T.String({ format: "uuid" }), imageId: T.String({ format: "uuid" }) });

// ---- Variants and stock ----

/** Upper-case letters, digits and dashes, 3–40 characters. */
export const Sku = T.String({ pattern: "^[A-Z0-9][A-Z0-9-]{1,38}[A-Z0-9]$" });
/** Variant axes by attribute code, e.g. {"color":"แดง","size":"M"}. */
export const VariantOptions = T.Record(T.String({ pattern: "^[a-z_]{2,30}$" }), Text(40), { maxProperties: 3 });
/** Satang; up to 10 million baht. */
export const PriceAmount = T.Integer({ minimum: 100, maximum: 1_000_000_000 });

export const CreateVariantBody = T.Object({
  sku: Sku,
  options: VariantOptions,
  price: PriceAmount,
  compareAt: Nullable(PriceAmount),
  stock: T.Integer({ minimum: 0, maximum: 1_000_000 }),
  lowStockThreshold: T.Optional(T.Integer({ minimum: 0, maximum: 10_000 })),
});
export type CreateVariantBody = Static<typeof CreateVariantBody>;

export const UpdateVariantBody = T.Object({
  sku: T.Optional(Sku),
  options: T.Optional(VariantOptions),
  price: T.Optional(PriceAmount),
  compareAt: T.Optional(Nullable(PriceAmount)),
  isActive: T.Optional(T.Boolean()),
  lowStockThreshold: T.Optional(T.Integer({ minimum: 0, maximum: 10_000 })),
});
export type UpdateVariantBody = Static<typeof UpdateVariantBody>;

export const AdjustStockBody = T.Object({
  mode: T.Union([T.Literal("set"), T.Literal("add")]),
  /** For "add" this may be negative (units removed). */
  quantity: T.Integer({ minimum: -1_000_000, maximum: 1_000_000 }),
  note: T.Optional(T.String({ maxLength: 200 })),
});
export type AdjustStockBody = Static<typeof AdjustStockBody>;

// ---- Overview ----

export const SellerOverviewDto = T.Object({
  store: SellerStoreDto,
  counts: T.Object({ draft: T.Integer(), active: T.Integer(), archived: T.Integer() }),
  lowStock: T.Array(T.Object({ productId: T.String(), title: T.String(), sku: T.String(), available: T.Integer() })),
  /** Paid seller orders waiting for the seller (Phase 5B). */
  orders: T.Object({ toPack: T.Integer(), toShip: T.Integer() }),
});
export type SellerOverviewDto = Static<typeof SellerOverviewDto>;
export const CreatedResponse = T.Object({ id: T.String() });

// ---- Uploads (presigned PUT straight to storage) ----

export const SELLER_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
/** Browsers send CSV as text/csv, or application/vnd.ms-excel on Windows. */
export const SELLER_CSV_TYPES = ["text/csv", "application/vnd.ms-excel", "text/plain"] as const;
export const MAX_SELLER_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_PRODUCT_IMAGES = 10;

export const SellerPresignBody = T.Object({
  purpose: T.Union([T.Literal("product_image"), T.Literal("store_logo"), T.Literal("import_csv")]),
  filename: T.String({ minLength: 1, maxLength: 200 }),
  contentType: T.Union([...SELLER_IMAGE_TYPES, ...SELLER_CSV_TYPES].map((t) => T.Literal(t))),
  size: T.Integer({ minimum: 1, maximum: MAX_SELLER_IMAGE_BYTES }),
});
export type SellerPresignBody = Static<typeof SellerPresignBody>;

export const AddImageBody = T.Object({ key: T.String({ minLength: 1, maxLength: 500 }), alt: T.Optional(T.String({ maxLength: 200 })) });
export type AddImageBody = Static<typeof AddImageBody>;
export const ReorderImagesBody = T.Object({ imageIds: T.Array(T.String({ format: "uuid" }), { minItems: 1, maxItems: MAX_PRODUCT_IMAGES }) });
export type ReorderImagesBody = Static<typeof ReorderImagesBody>;
export const SetLogoBody = T.Object({ key: T.String({ minLength: 1, maxLength: 500 }) });

// ---- CSV import ----

/** Columns of the import file, in template order. One row = one variant; rows sharing a handle form a product. */
export const IMPORT_COLUMNS = ["handle", "title", "category", "brand", "description", "sku", "color", "size", "price", "compare_at", "stock"] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];
export const REQUIRED_IMPORT_COLUMNS: ImportColumn[] = ["handle", "title", "category", "sku", "price", "stock"];
export const MAX_IMPORT_ROWS = 1000;

export const ImportStatus = T.Union([T.Literal("queued"), T.Literal("processing"), T.Literal("completed"), T.Literal("failed")]);
export const ImportErrorDto = T.Object({ row: T.Integer(), column: Nullable(T.String()), message: T.String() });
export type ImportErrorDto = Static<typeof ImportErrorDto>;

export const ImportDto = T.Object({
  id: T.String(),
  fileName: T.String(),
  status: ImportStatus,
  totalRows: T.Integer(),
  createdCount: T.Integer(),
  updatedCount: T.Integer(),
  errorCount: T.Integer(),
  /** First errors (the full list is in the CSV report). */
  errors: T.Array(ImportErrorDto),
  failureReason: Nullable(T.String()),
  createdAt: T.String(),
  updatedAt: T.String(),
});
export type ImportDto = Static<typeof ImportDto>;
export const ImportList = T.Object({ items: T.Array(ImportDto) });
export type ImportList = Static<typeof ImportList>;

export const CreateImportBody = T.Object({ key: T.String({ minLength: 1, maxLength: 500 }), fileName: T.String({ minLength: 1, maxLength: 200 }) });
export type CreateImportBody = Static<typeof CreateImportBody>;
export const ImportIdParams = T.Object({ id: T.String({ format: "uuid" }) });
