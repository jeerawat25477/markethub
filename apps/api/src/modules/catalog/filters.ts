import { PAGE_SIZE_MAX, type SearchQuery, type SearchSort } from "@repo/contracts";
import { normalizeSearch } from "@repo/db/search";

export const DEFAULT_PAGE_SIZE = 24;
const MAX_LIST = 20;
const MAX_TERMS = 5;

export type SearchFilters = {
  /** Whitespace-separated query terms; every term must match (AND). */
  terms: string[];
  /** The normalised full query, used for ranking. */
  q: string;
  category: string | null;
  brands: string[];
  stores: string[];
  minPrice: number | null;
  maxPrice: number | null;
  rating: number | null;
  inStock: boolean;
  sort: SearchSort;
  page: number;
  pageSize: number;
};

function list(value: string | undefined): string[] {
  if (!value) return [];
  const items = value
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[a-z0-9-]{1,80}$/.test(s));
  return [...new Set(items)].slice(0, MAX_LIST);
}

/** Turns the validated query string into the filter object the SQL builder uses. */
const int = (n: number | undefined) => (n === undefined ? null : Math.floor(n));

export function parseSearchFilters(query: SearchQuery): SearchFilters {
  const q = normalizeSearch(query.q ?? "");
  let minPrice = int(query.minPrice);
  let maxPrice = int(query.maxPrice);
  // A reversed range is a user slip, not an empty result
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) [minPrice, maxPrice] = [maxPrice, minPrice];
  return {
    terms: q ? q.split(" ").slice(0, MAX_TERMS) : [],
    q,
    category: query.category?.trim().toLowerCase() || null,
    brands: list(query.brand),
    stores: list(query.store),
    minPrice,
    maxPrice,
    rating: int(query.rating),
    inStock: query.inStock ?? false,
    // Relevance needs a query; without one, best sellers is the useful default
    sort: query.sort ?? (q ? "relevance" : "best_selling"),
    page: int(query.page) ?? 1,
    pageSize: Math.min(int(query.pageSize) ?? DEFAULT_PAGE_SIZE, PAGE_SIZE_MAX),
  };
}
