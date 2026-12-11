import { Elysia, t } from "elysia";
import {
  CategoryTree,
  SITEMAP_MAX_PRODUCTS,
  SitemapResponse,
  ErrorResponse,
  HomeResponse,
  ProductCardList,
  ProductDetail,
  ProductsByIdsQuery,
  SearchQuery,
  SearchResponse,
  SuggestResponse,
} from "@repo/contracts";
import { db, settings } from "@repo/db";
import { normalizeSearch } from "@repo/db/search";
import { storage } from "../../lib/services";
import { parseSearchFilters } from "./filters";
import { toCategoryRef, toCategoryTree, toImage, toProductCard, toProductDetail } from "./mappers";
import * as q from "./queries";

/** Popular categories (with their children) in the admin's order; all top-level ones while none is picked. */
function popularTree(all: Parameters<typeof toCategoryTree>[0], popularIds: string[]) {
  if (popularIds.length === 0) return toCategoryTree(all);
  return popularIds
    .map((id) => all.find((c) => c.id === id))
    .filter((c) => c !== undefined)
    .map((c) => ({ ...toCategoryRef(c), icon: c.icon, children: all.filter((k) => k.parentId === c.id).map(toCategoryRef) }));
}

const urlFor = (key: string) => storage.publicUrl(key);
const cards = (rows: q.CardRowList) => rows.map((r) => toProductCard(r, urlFor));
const facet = (rows: q.FacetRow[]) => rows.map((r) => ({ slug: r.slug, name: { th: r.nameTh, en: r.nameEn }, count: r.count }));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOME_SECTION_SIZE = 8;

/** Public, read-only catalog for guests and shoppers. */
export const catalogRoutes = new Elysia({ prefix: "/api/catalog" })
  .get("/categories", async () => toCategoryTree(await q.listCategories()), {
    response: { 200: CategoryTree },
  })
  // What sitemap.xml lists; the web caches it for an hour
  .get(
    "/sitemap",
    async ({ set }) => {
      set.headers["cache-control"] = "public, max-age=3600";
      return q.sitemapEntries(SITEMAP_MAX_PRODUCTS);
    },
    { response: { 200: SitemapResponse } },
  )
  .get(
    "/search",
    async ({ query }) => {
      const filters = parseSearchFilters(query);
      const [result, category] = await Promise.all([
        q.searchProducts(filters),
        filters.category ? q.categoryWithParent(filters.category) : null,
      ]);
      return {
        items: cards(result.items),
        total: result.total,
        page: filters.page,
        pageSize: filters.pageSize,
        category: category
          ? {
              ...toCategoryRef(category),
              parent: category.pId
                ? toCategoryRef({ id: category.pId, slug: category.pSlug!, nameTh: category.pNameTh!, nameEn: category.pNameEn! })
                : null,
            }
          : null,
        facets: {
          categories: facet(result.facets.categories),
          brands: facet(result.facets.brands),
          stores: facet(result.facets.stores),
          price: result.facets.price,
        },
      };
    },
    { query: SearchQuery, response: { 200: SearchResponse } },
  )
  .get(
    "/suggest",
    async ({ query }) => {
      const text = normalizeSearch(query.q);
      if (!text) return { products: [], categories: [], brands: [] };
      const r = await q.suggest(text.split(" ").slice(0, 5), text);
      return {
        products: r.products.map((p) => ({ slug: p.slug, title: p.title, image: toImage(urlFor, p.imageKey, p.imageAlt || p.title) })),
        categories: r.categories.map(toCategoryRef),
        brands: r.brands,
      };
    },
    { query: t.Object({ q: t.String({ maxLength: 100 }) }), response: { 200: SuggestResponse } },
  )
  .get(
    "/products",
    async ({ query }) => {
      const ids = [...new Set(query.ids.split(","))].filter((id) => UUID.test(id)).slice(0, 24);
      return cards(await q.cardsByIds(ids));
    },
    { query: ProductsByIdsQuery, response: { 200: ProductCardList } },
  )
  .get(
    "/products/:slug",
    async ({ params, status }) => {
      const bundle = await q.productBySlug(params.slug);
      if (!bundle) return status(404, { error: "Product not found" });
      return toProductDetail(bundle, urlFor);
    },
    { params: t.Object({ slug: t.String({ maxLength: 200 }) }), response: { 200: ProductDetail, 404: ErrorResponse } },
  )
  .get("/products/:slug/related", async ({ params }) => cards(await q.relatedCards(params.slug, 8)), {
    params: t.Object({ slug: t.String({ maxLength: 200 }) }),
    response: { 200: ProductCardList },
  })
  .get(
    "/home",
    async () => {
      const sections = (await settings.homeSections(db)).filter((s) => s.enabled).map((s) => s.key);
      const on = new Set(sections);
      const none = Promise.resolve([] as never[]);
      const [banners, categories, popular, flashDeals, featured, bestSellers, newArrivals] = await Promise.all([
        on.has("banners") ? q.activeBanners() : none,
        on.has("categories") ? q.listCategories() : none,
        on.has("categories") ? q.popularCategoryIds() : none,
        on.has("flash_deals") ? q.flashDealCards(HOME_SECTION_SIZE) : none,
        on.has("featured") ? q.featuredCards(HOME_SECTION_SIZE) : none,
        on.has("best_sellers") ? q.bestSellerCards(HOME_SECTION_SIZE) : none,
        on.has("new_arrivals") ? q.newestCards(HOME_SECTION_SIZE) : none,
      ]);
      return {
        sections,
        banners: banners.map((b) => ({
          id: b.id,
          image: { url: urlFor(b.storageKey), alt: b.titleTh },
          title: { th: b.titleTh, en: b.titleEn },
          subtitle: { th: b.subtitleTh ?? "", en: b.subtitleEn ?? "" },
          href: b.href,
        })),
        categories: popularTree(categories, popular.map((p) => p.id)),
        flashDeals: cards(flashDeals),
        featured: cards(featured),
        bestSellers: cards(bestSellers),
        newArrivals: cards(newArrivals),
      };
    },
    { response: { 200: HomeResponse } },
  );
