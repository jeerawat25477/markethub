import type { ImageDto, ProductCard, ProductDetail } from "@repo/contracts";

/**
 * DB rows → DTOs. Pure functions: no I/O, so pricing rules can be unit tested.
 * `publicUrl` turns a storage key into a browser URL.
 */
export type UrlFor = (storageKey: string) => string;

type Money = { amount: number; currency: "THB" };

export type PriceInput = {
  priceAmount: number;
  compareAtAmount: number | null;
  currency: string;
  dealAmount: number | null;
  dealEndsAt: Date | string | null;
};

/**
 * The price a buyer pays now. A running flash deal wins; the struck-through
 * price is then the variant's compare-at price if higher, else its normal price.
 * A deal at or above the normal price is ignored (bad data must not raise a price).
 */
export function effectivePrice(v: PriceInput): { price: Money; compareAt: Money | null; dealEndsAt: string | null } {
  const currency = "THB" as const;
  if (v.currency !== currency) throw new Error(`Unsupported currency ${v.currency}`);
  const dealApplies = v.dealAmount !== null && v.dealAmount < v.priceAmount && v.dealEndsAt !== null;
  if (dealApplies) {
    const was = Math.max(v.priceAmount, v.compareAtAmount ?? 0);
    return {
      price: { amount: v.dealAmount!, currency },
      compareAt: { amount: was, currency },
      dealEndsAt: new Date(v.dealEndsAt!).toISOString(),
    };
  }
  return {
    price: { amount: v.priceAmount, currency },
    compareAt: v.compareAtAmount !== null && v.compareAtAmount > v.priceAmount ? { amount: v.compareAtAmount, currency } : null,
    dealEndsAt: null,
  };
}

/** rating_avg is stored ×100 as an integer. */
export const toRating = (avg: number, count: number) => ({ average: count > 0 ? avg / 100 : 0, count });

export function toImage(urlFor: UrlFor, key: string | null, alt: string): ImageDto | null {
  return key ? { url: urlFor(key), alt } : null;
}

export type CardRow = PriceInput & {
  id: string;
  slug: string;
  title: string;
  imageKey: string | null;
  imageAlt: string | null;
  ratingAvg: number;
  ratingCount: number;
  soldCount: number;
  available: number;
  storeSlug: string;
  storeName: string;
};

export function toProductCard(row: CardRow, urlFor: UrlFor): ProductCard {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    image: toImage(urlFor, row.imageKey, row.imageAlt || row.title),
    ...effectivePrice(row),
    rating: toRating(row.ratingAvg, row.ratingCount),
    soldCount: row.soldCount,
    inStock: row.available > 0,
    store: { slug: row.storeSlug, name: row.storeName },
  };
}

export type CategoryRowLike = { id: string; parentId: string | null; slug: string; nameTh: string; nameEn: string; icon: string | null };

export const toCategoryRef = (c: { id: string; slug: string; nameTh: string; nameEn: string }) => ({
  id: c.id,
  slug: c.slug,
  name: { th: c.nameTh, en: c.nameEn },
});

/** Flat rows → two-level tree, keeping the incoming sort order. */
export function toCategoryTree(rows: CategoryRowLike[]) {
  const roots = rows.filter((r) => r.parentId === null);
  return roots.map((root) => ({
    ...toCategoryRef(root),
    icon: root.icon,
    children: rows.filter((r) => r.parentId === root.id).map(toCategoryRef),
  }));
}

type DetailInput = {
  product: {
    id: string; slug: string; title: string; description: string; ratingAvg: number; ratingCount: number; soldCount: number;
    brandSlug: string | null; brandName: string | null; storeSlug: string; storeName: string;
  };
  variants: (PriceInput & {
    id: string; sku: string; options: Record<string, string>; available: number; lowStockThreshold: number; isDefault: boolean;
  })[];
  images: { storageKey: string; alt: string; variantId: string | null }[];
  specs: { nameTh: string; nameEn: string; value: string }[];
  axes: { code: string; nameTh: string; nameEn: string }[];
  breadcrumb: CategoryRowLike[];
};

export function toProductDetail(d: DetailInput, urlFor: UrlFor): ProductDetail {
  const images = d.images.map((i) => ({ url: urlFor(i.storageKey), alt: i.alt || d.product.title }));
  // A variant without its own picture shows the picture of a sibling with the same colour.
  const imageIndexFor = (v: DetailInput["variants"][number]) => {
    const own = d.images.findIndex((i) => i.variantId === v.id);
    if (own >= 0) return own;
    const color = v.options.color;
    if (!color) return null;
    const sibling = d.variants.find((o) => o.options.color === color && d.images.some((i) => i.variantId === o.id));
    return sibling ? d.images.findIndex((i) => i.variantId === sibling.id) : null;
  };
  const axes = d.axes
    .map((a) => ({
      code: a.code,
      name: { th: a.nameTh, en: a.nameEn },
      values: [...new Set(d.variants.map((v) => v.options[a.code]).filter((x): x is string => Boolean(x)))],
    }))
    .filter((a) => a.values.length > 0);

  return {
    id: d.product.id,
    slug: d.product.slug,
    title: d.product.title,
    description: d.product.description,
    brand: d.product.brandSlug ? { slug: d.product.brandSlug, name: d.product.brandName ?? "" } : null,
    store: { slug: d.product.storeSlug, name: d.product.storeName },
    breadcrumb: d.breadcrumb.map(toCategoryRef),
    images,
    axes,
    variants: d.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      options: v.options,
      ...effectivePrice(v),
      available: Math.max(0, v.available),
      lowStock: v.available > 0 && v.available <= v.lowStockThreshold,
      isDefault: v.isDefault,
      imageIndex: imageIndexFor(v),
    })),
    specs: d.specs.map((s) => ({ name: { th: s.nameTh, en: s.nameEn }, value: s.value })),
    rating: toRating(d.product.ratingAvg, d.product.ratingCount),
    soldCount: d.product.soldCount,
  };
}
