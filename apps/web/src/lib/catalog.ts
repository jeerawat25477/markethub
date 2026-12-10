import { formatMoney, type LocalizedText, SEARCH_SORTS, type SearchSort } from "@repo/contracts";

export const pickName = (text: LocalizedText, locale: string) => (locale === "en" ? text.en : text.th);

const MONEY_LOCALE: Record<string, string> = { th: "th-TH", en: "en-US" };
export const money = (m: { amount: number; currency: "THB" }, locale: string) =>
  formatMoney(m.amount, m.currency, MONEY_LOCALE[locale] ?? "th-TH");

/** Whole-percent discount, rounded down so we never overstate it. */
export const discountPercent = (price: number, was: number) => (was > price ? Math.floor(((was - price) / was) * 100) : 0);

/**
 * Listing filters as they appear in the page URL. Prices are whole baht here
 * (readable, shareable links) and satang in the API.
 */
export type ListingParams = {
  q?: string;
  category?: string;
  brand?: string;
  store?: string;
  min?: string;
  max?: string;
  rating?: string;
  stock?: string;
  sort?: string;
  page?: string;
};

export const LISTING_KEYS = ["q", "category", "brand", "store", "min", "max", "rating", "stock", "sort", "page"] as const;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function readListingParams(sp: Record<string, string | string[] | undefined>): ListingParams {
  const out: ListingParams = {};
  for (const key of LISTING_KEYS) {
    const v = first(sp[key])?.trim();
    if (v) out[key] = v;
  }
  return out;
}

const wholeNumber = (v: string | undefined) => (v && /^\d{1,9}$/.test(v) ? Number(v) : undefined);

export function isSort(v: string | undefined): v is SearchSort {
  return SEARCH_SORTS.includes(v as SearchSort);
}

/** URL params → API query string. Invalid values are dropped rather than failing the page. */
export function toApiQuery(p: ListingParams, pageSize = 24): string {
  const qs = new URLSearchParams();
  if (p.q) qs.set("q", p.q.slice(0, 100));
  if (p.category) qs.set("category", p.category);
  if (p.brand) qs.set("brand", p.brand);
  if (p.store) qs.set("store", p.store);
  const min = wholeNumber(p.min);
  const max = wholeNumber(p.max);
  if (min !== undefined) qs.set("minPrice", String(min * 100));
  if (max !== undefined) qs.set("maxPrice", String(max * 100));
  const rating = wholeNumber(p.rating);
  if (rating && rating >= 1 && rating <= 5) qs.set("rating", String(rating));
  if (p.stock === "1") qs.set("inStock", "true");
  if (isSort(p.sort)) qs.set("sort", p.sort);
  const page = wholeNumber(p.page);
  if (page && page > 1) qs.set("page", String(Math.min(page, 1000)));
  qs.set("pageSize", String(pageSize));
  return qs.toString();
}

/** Builds a listing href with some params changed; changing a filter returns to page 1. */
export function listingHref(base: string, current: ListingParams, changes: Partial<Record<keyof ListingParams, string | null>>) {
  const next = new URLSearchParams();
  const merged: Record<string, string | undefined | null> = { ...current, ...changes };
  if (!("page" in changes)) delete merged.page;
  for (const key of LISTING_KEYS) {
    const v = merged[key];
    if (v) next.set(key, v);
  }
  const s = next.toString();
  return s ? `${base}?${s}` : base;
}
