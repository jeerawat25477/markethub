import { Type as T, type Static } from "@sinclair/typebox";

/** Money on the wire: integer minor units (satang) plus currency. */
export const MoneyDto = T.Object({ amount: T.Integer(), currency: T.Literal("THB") });

/** Category, brand and attribute names come in both UI languages; the web picks by locale. */
export const LocalizedText = T.Object({ th: T.String(), en: T.String() });
export type LocalizedText = Static<typeof LocalizedText>;

export const ImageDto = T.Object({ url: T.String(), alt: T.String() });
export type ImageDto = Static<typeof ImageDto>;

export const CategoryRef = T.Object({ id: T.String(), slug: T.String(), name: LocalizedText });
export type CategoryRef = Static<typeof CategoryRef>;

export const CategoryNode = T.Object({
  ...CategoryRef.properties,
  icon: T.Union([T.String(), T.Null()]),
  children: T.Array(CategoryRef),
});
export type CategoryNode = Static<typeof CategoryNode>;
export const CategoryTree = T.Array(CategoryNode);

export const StoreRef = T.Object({ slug: T.String(), name: T.String() });

export const Rating = T.Object({
  /** 0–5 with two decimals; meaningful only when count > 0. */
  average: T.Number(),
  count: T.Integer(),
});

/** What a product tile needs: the cheapest active variant, with any running flash deal applied. */
export const ProductCard = T.Object({
  id: T.String(),
  slug: T.String(),
  title: T.String(),
  image: T.Union([ImageDto, T.Null()]),
  price: MoneyDto,
  /** Struck-through price: the variant's compare-at price, or its normal price during a deal. */
  compareAt: T.Union([MoneyDto, T.Null()]),
  dealEndsAt: T.Union([T.String({ format: "date-time" }), T.Null()]),
  rating: Rating,
  soldCount: T.Integer(),
  inStock: T.Boolean(),
  store: StoreRef,
});
export type ProductCard = Static<typeof ProductCard>;

export const SEARCH_SORTS = ["relevance", "price_asc", "price_desc", "newest", "best_selling"] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];
export const PAGE_SIZE_MAX = 48;

/**
 * Query string for GET /api/catalog/search. Lists are comma-separated slugs; prices are satang.
 * Numbers are T.Number, not T.Integer: Elysia only coerces Number from query strings. The API floors them.
 */
export const SearchQuery = T.Object({
  q: T.Optional(T.String({ maxLength: 100 })),
  category: T.Optional(T.String({ maxLength: 100 })),
  brand: T.Optional(T.String({ maxLength: 500 })),
  store: T.Optional(T.String({ maxLength: 500 })),
  minPrice: T.Optional(T.Number({ minimum: 0 })),
  maxPrice: T.Optional(T.Number({ minimum: 0 })),
  rating: T.Optional(T.Number({ minimum: 1, maximum: 5 })),
  inStock: T.Optional(T.Boolean()),
  sort: T.Optional(T.Union(SEARCH_SORTS.map((s) => T.Literal(s)))),
  page: T.Optional(T.Number({ minimum: 1, maximum: 1000 })),
  pageSize: T.Optional(T.Number({ minimum: 1, maximum: PAGE_SIZE_MAX })),
});
export type SearchQuery = Static<typeof SearchQuery>;

export const FacetValue = T.Object({ slug: T.String(), name: LocalizedText, count: T.Integer() });
export type FacetValue = Static<typeof FacetValue>;

export const SearchResponse = T.Object({
  items: T.Array(ProductCard),
  total: T.Integer(),
  page: T.Integer(),
  pageSize: T.Integer(),
  /** Set when the request filtered by category, so the page can show its name and breadcrumb. */
  category: T.Union([T.Object({ ...CategoryRef.properties, parent: T.Union([CategoryRef, T.Null()]) }), T.Null()]),
  facets: T.Object({
    categories: T.Array(FacetValue),
    brands: T.Array(FacetValue),
    stores: T.Array(FacetValue),
    price: T.Object({ min: T.Integer(), max: T.Integer() }),
  }),
});
export type SearchResponse = Static<typeof SearchResponse>;

export const SuggestResponse = T.Object({
  products: T.Array(T.Object({ slug: T.String(), title: T.String(), image: T.Union([ImageDto, T.Null()]) })),
  categories: T.Array(CategoryRef),
  brands: T.Array(T.Object({ slug: T.String(), name: T.String() })),
});
export type SuggestResponse = Static<typeof SuggestResponse>;

export const VariantDto = T.Object({
  id: T.String(),
  sku: T.String(),
  options: T.Record(T.String(), T.String()),
  price: MoneyDto,
  compareAt: T.Union([MoneyDto, T.Null()]),
  dealEndsAt: T.Union([T.String({ format: "date-time" }), T.Null()]),
  /** on_hand − reserved. */
  available: T.Integer(),
  lowStock: T.Boolean(),
  isDefault: T.Boolean(),
  /** Index into ProductDetail.images of this variant's first picture, if it has one. */
  imageIndex: T.Union([T.Integer(), T.Null()]),
});
export type VariantDto = Static<typeof VariantDto>;

export const ProductDetail = T.Object({
  id: T.String(),
  slug: T.String(),
  title: T.String(),
  description: T.String(),
  brand: T.Union([T.Object({ slug: T.String(), name: T.String() }), T.Null()]),
  store: StoreRef,
  /** Root first, the product's own category last. */
  breadcrumb: T.Array(CategoryRef),
  images: T.Array(ImageDto),
  /** Variant axes in display order, each with its values in variant order. */
  axes: T.Array(T.Object({ code: T.String(), name: LocalizedText, values: T.Array(T.String()) })),
  variants: T.Array(VariantDto),
  specs: T.Array(T.Object({ name: LocalizedText, value: T.String() })),
  rating: Rating,
  soldCount: T.Integer(),
});
export type ProductDetail = Static<typeof ProductDetail>;

export const ProductCardList = T.Array(ProductCard);

export const ProductsByIdsQuery = T.Object({ ids: T.String({ maxLength: 2000 }) });

/** The home page's built-in sections (Phase 7B: an admin orders them and switches them off). */
export const HOME_SECTIONS = ["banners", "categories", "flash_deals", "featured", "best_sellers", "new_arrivals"] as const;
export const HomeSectionKey = T.Union([
  T.Literal("banners"),
  T.Literal("categories"),
  T.Literal("flash_deals"),
  T.Literal("featured"),
  T.Literal("best_sellers"),
  T.Literal("new_arrivals"),
]);
export type HomeSectionKey = Static<typeof HomeSectionKey>;

export const HomeResponse = T.Object({
  /** Enabled sections in display order; the lists of disabled ones are empty. */
  sections: T.Array(HomeSectionKey),
  banners: T.Array(
    T.Object({ id: T.String(), image: ImageDto, title: LocalizedText, subtitle: LocalizedText, href: T.String() }),
  ),
  categories: T.Array(CategoryNode),
  flashDeals: T.Array(ProductCard),
  featured: T.Array(ProductCard),
  bestSellers: T.Array(ProductCard),
  newArrivals: T.Array(ProductCard),
});
export type HomeResponse = Static<typeof HomeResponse>;

/** Public pages for sitemap.xml: what search engines may list (ADR-057). */
export const SITEMAP_MAX_PRODUCTS = 45_000;
const SitemapEntry = T.Object({ slug: T.String(), updatedAt: T.String({ format: "date-time" }) });
export const SitemapResponse = T.Object({ categories: T.Array(SitemapEntry), products: T.Array(SitemapEntry) });
export type SitemapResponse = Static<typeof SitemapResponse>;
