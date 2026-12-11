/**
 * Admin marketplace set-up (Phase 7B): categories, brands, attributes, the home page
 * (sections, banners, featured products, popular categories), flash deals, store coupon
 * oversight, platform fee and default shipping, and CSV reports. Money fields are satang.
 */
import { Type as T, type Static, type TSchema } from "@sinclair/typebox";
import { HomeSectionKey, MoneyDto } from "./catalog";
import { MAX_SELLER_IMAGE_BYTES, SELLER_IMAGE_TYPES } from "./seller-catalog";

const Nullable = <S extends TSchema>(s: S) => T.Union([s, T.Null()]);
const Text = (maxLength: number, minLength = 1) => T.String({ minLength, maxLength, pattern: "\\S" });
const PageNo = T.Optional(T.Number({ minimum: 1, maximum: 1000 }));
const Search = T.Optional(T.String({ maxLength: 100 }));
const Paged = <S extends TSchema>(item: S) => T.Object({ items: T.Array(item), page: T.Integer(), pageCount: T.Integer(), total: T.Integer() });
const When = T.String({ format: "date-time" });
const Uuid = T.String({ format: "uuid" });
const Satang = T.Integer({ minimum: 1, maximum: 100_000_000 });

/** Lower-case words joined by "-" (category and brand URLs). Fixed once created. */
export const Slug = T.String({ pattern: "^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$" });

// ---- Categories ----
export const AdminCategory = T.Object({
  id: T.String(),
  slug: T.String(),
  nameTh: T.String(),
  nameEn: T.String(),
  icon: Nullable(T.String()),
  parentId: Nullable(T.String()),
  sortOrder: T.Integer(),
  isPopular: T.Boolean(),
  popularPosition: T.Integer(),
  productCount: T.Integer(),
  childCount: T.Integer(),
});
export type AdminCategory = Static<typeof AdminCategory>;
export const AdminCategoryList = T.Object({ items: T.Array(AdminCategory) });
export type AdminCategoryList = Static<typeof AdminCategoryList>;
export const CreateCategoryBody = T.Object(
  {
    slug: Slug,
    nameTh: Text(80),
    nameEn: Text(80),
    icon: T.Optional(Nullable(T.String({ maxLength: 40 }))),
    parentId: T.Optional(Nullable(Uuid)),
    sortOrder: T.Optional(T.Integer({ minimum: 0, maximum: 9999 })),
  },
  { additionalProperties: false },
);
export type CreateCategoryBody = Static<typeof CreateCategoryBody>;
export const UpdateCategoryBody = T.Object(
  {
    nameTh: T.Optional(Text(80)),
    nameEn: T.Optional(Text(80)),
    icon: T.Optional(Nullable(T.String({ maxLength: 40 }))),
    parentId: T.Optional(Nullable(Uuid)),
    sortOrder: T.Optional(T.Integer({ minimum: 0, maximum: 9999 })),
    isPopular: T.Optional(T.Boolean()),
    popularPosition: T.Optional(T.Integer({ minimum: 0, maximum: 9999 })),
  },
  { additionalProperties: false, minProperties: 1 },
);
export type UpdateCategoryBody = Static<typeof UpdateCategoryBody>;

// ---- Brands ----
export const AdminBrand = T.Object({ id: T.String(), slug: T.String(), name: T.String(), productCount: T.Integer() });
export type AdminBrand = Static<typeof AdminBrand>;
export const AdminBrandQuery = T.Object({ q: Search, page: PageNo });
export const AdminBrandList = Paged(AdminBrand);
export type AdminBrandList = Static<typeof AdminBrandList>;
export const CreateBrandBody = T.Object({ slug: Slug, name: Text(80) }, { additionalProperties: false });
export type CreateBrandBody = Static<typeof CreateBrandBody>;
export const UpdateBrandBody = T.Object({ name: Text(80) }, { additionalProperties: false });
export type UpdateBrandBody = Static<typeof UpdateBrandBody>;

// ---- Attributes ----
export const AttributeCode = T.String({ pattern: "^[a-z][a-z0-9_]{1,29}$" });
export const AdminAttribute = T.Object({
  id: T.String(),
  code: T.String(),
  nameTh: T.String(),
  nameEn: T.String(),
  isVariantAxis: T.Boolean(),
  sortOrder: T.Integer(),
  /** Products with a value for it, or variants using it as an option. */
  usage: T.Integer(),
});
export type AdminAttribute = Static<typeof AdminAttribute>;
export const AdminAttributeList = T.Object({ items: T.Array(AdminAttribute) });
export type AdminAttributeList = Static<typeof AdminAttributeList>;
export const CreateAttributeBody = T.Object(
  { code: AttributeCode, nameTh: Text(60), nameEn: Text(60), isVariantAxis: T.Boolean(), sortOrder: T.Optional(T.Integer({ minimum: 0, maximum: 9999 })) },
  { additionalProperties: false },
);
export type CreateAttributeBody = Static<typeof CreateAttributeBody>;
export const UpdateAttributeBody = T.Object(
  { nameTh: T.Optional(Text(60)), nameEn: T.Optional(Text(60)), isVariantAxis: T.Optional(T.Boolean()), sortOrder: T.Optional(T.Integer({ minimum: 0, maximum: 9999 })) },
  { additionalProperties: false, minProperties: 1 },
);
export type UpdateAttributeBody = Static<typeof UpdateAttributeBody>;

// ---- Home page ----
export const HomeSection = T.Object({ key: HomeSectionKey, enabled: T.Boolean() });
export type HomeSection = Static<typeof HomeSection>;
/** All six keys, each once, in display order. */
export const HomeSectionsBody = T.Object({ items: T.Array(HomeSection, { minItems: 6, maxItems: 6 }) }, { additionalProperties: false });
export type HomeSectionsBody = Static<typeof HomeSectionsBody>;
export const AdminHomeProduct = T.Object({ id: T.String(), title: T.String(), slug: T.String(), store: T.String(), image: Nullable(T.String()) });
export const AdminHome = T.Object({
  sections: T.Array(HomeSection),
  featured: T.Array(AdminHomeProduct),
  popularCategories: T.Array(T.Object({ id: T.String(), nameTh: T.String(), nameEn: T.String(), popularPosition: T.Integer() })),
});
export type AdminHome = Static<typeof AdminHome>;
export const FeaturedBody = T.Object({ featured: T.Boolean() }, { additionalProperties: false });
export type FeaturedBody = Static<typeof FeaturedBody>;

// ---- Banners ----
export const AdminPresignBody = T.Object({
  filename: T.String({ minLength: 1, maxLength: 200 }),
  contentType: T.Union(SELLER_IMAGE_TYPES.map((t) => T.Literal(t))),
  size: T.Integer({ minimum: 1, maximum: MAX_SELLER_IMAGE_BYTES }),
});
export type AdminPresignBody = Static<typeof AdminPresignBody>;
/** A site path ("/c/men-clothing") or an https link. */
export const BannerHref = T.String({ maxLength: 300, pattern: "^(/[^/\\s][^\\s]*|/|https://[^\\s]+)$" });
export const AdminBanner = T.Object({
  id: T.String(),
  image: T.String(),
  titleTh: T.String(),
  titleEn: T.String(),
  subtitleTh: Nullable(T.String()),
  subtitleEn: Nullable(T.String()),
  href: T.String(),
  sortOrder: T.Integer(),
  startsAt: T.String(),
  endsAt: Nullable(T.String()),
  isActive: T.Boolean(),
  /** Active and inside its time window right now. */
  live: T.Boolean(),
});
export type AdminBanner = Static<typeof AdminBanner>;
export const AdminBannerList = T.Object({ items: T.Array(AdminBanner) });
export type AdminBannerList = Static<typeof AdminBannerList>;
const BannerFields = {
  titleTh: Text(80),
  titleEn: Text(80),
  subtitleTh: T.Optional(Nullable(T.String({ maxLength: 160 }))),
  subtitleEn: T.Optional(Nullable(T.String({ maxLength: 160 }))),
  href: BannerHref,
  sortOrder: T.Optional(T.Integer({ minimum: 0, maximum: 9999 })),
  startsAt: T.Optional(When),
  endsAt: T.Optional(Nullable(When)),
  isActive: T.Optional(T.Boolean()),
};
/** `key` is the uploaded image (from /api/admin/uploads/presign). */
export const CreateBannerBody = T.Object({ key: T.String({ minLength: 1, maxLength: 500 }), ...BannerFields }, { additionalProperties: false });
export type CreateBannerBody = Static<typeof CreateBannerBody>;
export const UpdateBannerBody = T.Partial(T.Object({ key: T.String({ minLength: 1, maxLength: 500 }), ...BannerFields }), {
  additionalProperties: false,
  minProperties: 1,
});
export type UpdateBannerBody = Static<typeof UpdateBannerBody>;

// ---- Flash deals ----
export const FlashDealStatus = T.Union([T.Literal("upcoming"), T.Literal("running"), T.Literal("ended")]);
export type FlashDealStatus = Static<typeof FlashDealStatus>;
export const AdminFlashDeal = T.Object({
  id: T.String(),
  sku: T.String(),
  options: T.Record(T.String(), T.String()),
  product: T.Object({ id: T.String(), title: T.String(), slug: T.String() }),
  store: T.Object({ id: T.String(), name: T.String() }),
  price: MoneyDto,
  dealPrice: MoneyDto,
  startsAt: T.String(),
  endsAt: T.String(),
  status: FlashDealStatus,
  createdBy: Nullable(T.String()),
});
export type AdminFlashDeal = Static<typeof AdminFlashDeal>;
export const AdminFlashDealQuery = T.Object({ status: T.Optional(FlashDealStatus), q: Search, page: PageNo });
export const AdminFlashDealList = Paged(AdminFlashDeal);
export type AdminFlashDealList = Static<typeof AdminFlashDealList>;
export const CreateFlashDealBody = T.Object(
  { sku: T.String({ minLength: 1, maxLength: 64 }), dealAmount: Satang, startsAt: When, endsAt: When },
  { additionalProperties: false },
);
export type CreateFlashDealBody = Static<typeof CreateFlashDealBody>;
export const UpdateFlashDealBody = T.Object(
  { dealAmount: T.Optional(Satang), startsAt: T.Optional(When), endsAt: T.Optional(When) },
  { additionalProperties: false, minProperties: 1 },
);
export type UpdateFlashDealBody = Static<typeof UpdateFlashDealBody>;

// ---- Store coupons ----
export const AdminCouponState = T.Union([T.Literal("live"), T.Literal("scheduled"), T.Literal("expired"), T.Literal("off"), T.Literal("disabled")]);
export type AdminCouponState = Static<typeof AdminCouponState>;
export const AdminCoupon = T.Object({
  id: T.String(),
  code: T.String(),
  store: T.Object({ id: T.String(), name: T.String() }),
  kind: T.Union([T.Literal("percent"), T.Literal("amount")]),
  percentOff: Nullable(T.Integer()),
  amountOff: Nullable(MoneyDto),
  minSpend: MoneyDto,
  startsAt: T.String(),
  endsAt: T.String(),
  usedCount: T.Integer(),
  usageLimit: Nullable(T.Integer()),
  state: AdminCouponState,
  disabledReason: Nullable(T.String()),
});
export type AdminCoupon = Static<typeof AdminCoupon>;
export const AdminCouponQuery = T.Object({ state: T.Optional(AdminCouponState), q: Search, page: PageNo });
export const AdminCouponList = Paged(AdminCoupon);
export type AdminCouponList = Static<typeof AdminCouponList>;

// ---- Fee and shipping ----
export const VAT_RATE_BPS = 700;
export const PlatformSettings = T.Object({
  commissionBps: T.Integer(),
  /** Thai VAT, included in prices; shown, not editable. */
  vatRateBps: T.Integer(),
  updatedAt: Nullable(T.String()),
  updatedBy: Nullable(T.String()),
});
export type PlatformSettings = Static<typeof PlatformSettings>;
export const PlatformSettingsBody = T.Object({ commissionBps: T.Integer({ minimum: 0, maximum: 5000 }) }, { additionalProperties: false });
export type PlatformSettingsBody = Static<typeof PlatformSettingsBody>;
export const AdminShippingMethod = T.Object({
  id: T.String(),
  code: T.String(),
  nameTh: T.String(),
  nameEn: T.String(),
  fee: MoneyDto,
  freeThreshold: Nullable(MoneyDto),
  etaDaysMin: T.Integer(),
  etaDaysMax: T.Integer(),
  isActive: T.Boolean(),
  /** Stores with their own row for this code (not affected by the default). */
  storeOverrides: T.Integer(),
});
export type AdminShippingMethod = Static<typeof AdminShippingMethod>;
export const AdminShippingList = T.Object({ items: T.Array(AdminShippingMethod) });
export type AdminShippingList = Static<typeof AdminShippingList>;
export const UpdateShippingBody = T.Object(
  {
    nameTh: T.Optional(Text(60)),
    nameEn: T.Optional(Text(60)),
    feeAmount: T.Optional(T.Integer({ minimum: 0, maximum: 10_000_000 })),
    freeThresholdAmount: T.Optional(Nullable(T.Integer({ minimum: 0, maximum: 100_000_000 }))),
    etaDaysMin: T.Optional(T.Integer({ minimum: 0, maximum: 60 })),
    etaDaysMax: T.Optional(T.Integer({ minimum: 0, maximum: 60 })),
    isActive: T.Optional(T.Boolean()),
  },
  { additionalProperties: false, minProperties: 1 },
);
export type UpdateShippingBody = Static<typeof UpdateShippingBody>;

// ---- CSV reports ----
export const REPORT_KINDS = ["orders", "payments", "refunds", "store-balances", "inventory-movements", "audit"] as const;
export const ReportKind = T.Union([
  T.Literal("orders"),
  T.Literal("payments"),
  T.Literal("refunds"),
  T.Literal("store-balances"),
  T.Literal("inventory-movements"),
  T.Literal("audit"),
]);
export type ReportKind = Static<typeof ReportKind>;
export const MAX_REPORT_DAYS = 366;
const Day = T.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" });
/** Inclusive Bangkok calendar days. */
export const ReportQuery = T.Object({ from: Day, to: Day });
export type ReportQuery = Static<typeof ReportQuery>;
