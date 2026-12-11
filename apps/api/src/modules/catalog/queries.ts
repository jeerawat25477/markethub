import { db } from "@repo/db";
import { escapeLike } from "@repo/db/search";
import { type SQL, sql } from "drizzle-orm";
import type { SearchFilters } from "./filters";
import type { CardRow } from "./mappers";

/**
 * Read-side catalog SQL. Only active, non-deleted products in active stores are
 * ever visible here. Prices are compared on the effective price (running flash
 * deal or normal price) of each product's cheapest active variant.
 */

const rows = async <T>(query: SQL) => (await db.execute(query)) as unknown as T[];

const VISIBLE = sql`p.status = 'active' and p.deleted_at is null and s.status = 'active'`;

/**
 * Joins that give one row per product with its cheapest effective variant and stock.
 * Facets stop here; cards add the first image (IMAGE_JOIN). Leaving it out of the four
 * facet queries saves a lateral lookup per product (Phase 8 EXPLAIN, techContext).
 */
const PRICE_STOCK_FROM = sql`
  from products p
  join stores s on s.id = p.store_id
  join lateral (
    select pv.price_amount, pv.compare_at_amount, pv.currency, fd.deal_amount, fd.ends_at as deal_ends_at,
           coalesce(least(fd.deal_amount, pv.price_amount), pv.price_amount) as effective
    from product_variants pv
    left join lateral (
      select f.deal_amount, f.ends_at from flash_deals f
      where f.variant_id = pv.id and f.starts_at <= now() and f.ends_at > now()
      order by f.deal_amount limit 1
    ) fd on true
    where pv.product_id = p.id and pv.is_active
    order by effective, pv.position
    limit 1
  ) best on true
  join lateral (
    select coalesce(sum(i.on_hand - i.reserved), 0)::int as available
    from inventory i join product_variants v2 on v2.id = i.variant_id
    where v2.product_id = p.id and v2.is_active
  ) stock on true`;

const IMAGE_JOIN = sql`
  left join lateral (
    select coalesce(m.thumb_key, m.storage_key) as storage_key, pi.alt from product_images pi join media_assets m on m.id = pi.media_asset_id and m.status <> 'failed'
    where pi.product_id = p.id order by pi.position limit 1
  ) img on true`;

/** Product cards: price, stock and the first image. */
const CARD_FROM = sql`${PRICE_STOCK_FROM} ${IMAGE_JOIN}`;

const CARD_COLUMNS = sql`
  p.id, p.slug, p.title, p.rating_avg as "ratingAvg", p.rating_count as "ratingCount", p.sold_count as "soldCount",
  best.price_amount as "priceAmount", best.compare_at_amount as "compareAtAmount", best.currency,
  best.deal_amount as "dealAmount", best.deal_ends_at as "dealEndsAt",
  stock.available, img.storage_key as "imageKey", img.alt as "imageAlt",
  s.slug as "storeSlug", s.name as "storeName"`;

const ORDER: Record<SearchFilters["sort"], SQL> = {
  relevance: sql`p.sold_count desc, p.created_at desc`, // after the text rank: exact title, title prefix, in title, other fields
  price_asc: sql`best.effective asc, p.sold_count desc`,
  price_desc: sql`best.effective desc, p.sold_count desc`,
  newest: sql`p.created_at desc`,
  best_selling: sql`p.sold_count desc, p.rating_count desc, p.created_at desc`,
};

function textMatch(terms: string[]): SQL {
  if (!terms.length) return sql`true`;
  return sql.join(
    terms.map((t) => sql`p.search_text ilike ${`%${escapeLike(t)}%`}`),
    sql` and `,
  );
}

/** The category and every child below it (the tree is two levels deep). */
const categoryScope = (slug: string) => sql`p.category_id in (
  select c.id from categories c where c.slug = ${slug}
  union select c.id from categories c join categories parent on parent.id = c.parent_id where parent.slug = ${slug})`;

const inList = (column: SQL, values: string[]) =>
  values.length ? sql`${column} in (${sql.join(values.map((v) => sql`${v}`), sql`, `)})` : sql`true`;

export async function searchProducts(f: SearchFilters) {
  // Facets ignore their own filter so a shopper can widen a selection.
  const base = [VISIBLE, textMatch(f.terms)];
  const byCategory = f.category ? categoryScope(f.category) : sql`true`;
  const byBrand = inList(sql`(select b.slug from brands b where b.id = p.brand_id)`, f.brands);
  const byStore = inList(sql`s.slug`, f.stores);
  const byPrice = sql.join(
    [
      f.minPrice !== null ? sql`best.effective >= ${f.minPrice}` : sql`true`,
      f.maxPrice !== null ? sql`best.effective <= ${f.maxPrice}` : sql`true`,
    ],
    sql` and `,
  );
  const byRating = f.rating !== null ? sql`p.rating_count > 0 and p.rating_avg >= ${f.rating * 100}` : sql`true`;
  const byStock = f.inStock ? sql`stock.available > 0` : sql`true`;
  const where = (...parts: SQL[]) => sql.join(parts, sql` and `);

  const rank = f.q
    ? sql`case when lower(p.title) = ${f.q} then 0
               when lower(p.title) like ${`${escapeLike(f.q)}%`} then 1
               when lower(p.title) like ${`%${escapeLike(f.q)}%`} then 2
               else 3 end,
          word_similarity(${f.q}, p.search_text) desc, `
    : sql``;
  const order = f.sort === "relevance" ? sql`${rank}${ORDER.relevance}` : ORDER[f.sort];

  const [items, categories, brands, stores, price] = await Promise.all([
    rows<CardRow & { total: number }>(sql`
      select ${CARD_COLUMNS}, count(*) over()::int as total
      ${CARD_FROM}
      where ${where(...base, byCategory, byBrand, byStore, byPrice, byRating, byStock)}
      order by ${order}, p.id
      limit ${f.pageSize} offset ${(f.page - 1) * f.pageSize}`),
    // Category facet: top-level categories, counted over the text match only
    rows<FacetRow>(sql`
      select root.slug, root.name_th as "nameTh", root.name_en as "nameEn", count(*)::int as count
      ${PRICE_STOCK_FROM}
      join categories c on c.id = p.category_id
      join categories root on root.id = coalesce(c.parent_id, c.id)
      where ${where(...base, byBrand, byStore, byPrice, byRating, byStock)}
      group by root.slug, root.name_th, root.name_en, root.sort_order order by root.sort_order`),
    rows<FacetRow>(sql`
      select b.slug, b.name as "nameTh", b.name as "nameEn", count(*)::int as count
      ${PRICE_STOCK_FROM}
      join brands b on b.id = p.brand_id
      where ${where(...base, byCategory, byStore, byPrice, byRating, byStock)}
      group by b.slug, b.name order by count desc, b.name`),
    rows<FacetRow>(sql`
      select s.slug, s.name as "nameTh", s.name as "nameEn", count(*)::int as count
      ${PRICE_STOCK_FROM}
      where ${where(...base, byCategory, byBrand, byPrice, byRating, byStock)}
      group by s.slug, s.name order by count desc, s.name`),
    rows<{ min: number | null; max: number | null }>(sql`
      select min(best.effective)::int as min, max(best.effective)::int as max
      ${PRICE_STOCK_FROM}
      where ${where(...base, byCategory, byBrand, byStore, byRating, byStock)}`),
  ]);

  return {
    items,
    total: items[0]?.total ?? (f.page > 1 ? await countOnly() : 0),
    facets: { categories, brands, stores, price: { min: price[0]?.min ?? 0, max: price[0]?.max ?? 0 } },
  };

  // A page past the end has no rows to carry the window count; count separately.
  async function countOnly() {
    const [r] = await rows<{ total: number }>(sql`
      select count(*)::int as total ${PRICE_STOCK_FROM}
      where ${where(...base, byCategory, byBrand, byStore, byPrice, byRating, byStock)}`);
    return r?.total ?? 0;
  }
}

export type FacetRow = { slug: string; nameTh: string; nameEn: string; count: number };

export type CategoryRow = {
  id: string;
  parentId: string | null;
  slug: string;
  nameTh: string;
  nameEn: string;
  icon: string | null;
};

export const listCategories = () =>
  rows<CategoryRow>(sql`
    select id, parent_id as "parentId", slug, name_th as "nameTh", name_en as "nameEn", icon
    from categories order by sort_order, name_en`);

export async function cardsWhere(condition: SQL, order: SQL, limit: number) {
  return rows<CardRow>(sql`
    select ${CARD_COLUMNS} ${CARD_FROM}
    where ${VISIBLE} and ${condition}
    order by ${order}, p.id limit ${limit}`);
}

export const featuredCards = (limit: number) => cardsWhere(sql`p.is_featured`, sql`p.created_at desc`, limit);
export const bestSellerCards = (limit: number) => cardsWhere(sql`true`, ORDER.best_selling, limit);
export const newestCards = (limit: number) => cardsWhere(sql`true`, ORDER.newest, limit);
export const flashDealCards = (limit: number) =>
  cardsWhere(sql`best.deal_amount is not null`, sql`best.deal_ends_at asc`, limit);

export async function cardsByIds(ids: string[]) {
  if (!ids.length) return [];
  const list = await cardsWhere(sql`p.id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`, sql`p.id`, ids.length);
  const byId = new Map(list.map((r) => [r.id, r]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export async function relatedCards(slug: string, limit: number) {
  return cardsWhere(
    sql`p.slug <> ${slug} and p.category_id = (select category_id from products where slug = ${slug})`,
    ORDER.best_selling,
    limit,
  );
}

export async function suggest(terms: string[], q: string) {
  const pattern = `%${escapeLike(q)}%`;
  const [products, categories, brands] = await Promise.all([
    rows<{ slug: string; title: string; imageKey: string | null; imageAlt: string | null }>(sql`
      select p.slug, p.title, img.storage_key as "imageKey", img.alt as "imageAlt"
      from products p join stores s on s.id = p.store_id
      left join lateral (
        select coalesce(m.thumb_key, m.storage_key) as storage_key, pi.alt from product_images pi join media_assets m on m.id = pi.media_asset_id and m.status <> 'failed'
        where pi.product_id = p.id order by pi.position limit 1
      ) img on true
      where ${VISIBLE} and ${textMatch(terms)}
      order by case when lower(p.title) like ${`${escapeLike(q)}%`} then 0 else 1 end,
               word_similarity(${q}, p.search_text) desc, p.sold_count desc, p.slug
      limit 5`),
    rows<CategoryRow>(sql`
      select id, parent_id as "parentId", slug, name_th as "nameTh", name_en as "nameEn", icon from categories
      where name_th ilike ${pattern} or name_en ilike ${pattern} order by parent_id nulls first, sort_order limit 3`),
    rows<{ slug: string; name: string }>(sql`
      select slug, name from brands where name ilike ${pattern} order by name limit 3`),
  ]);
  return { products, categories, brands };
}

export async function productBySlug(slug: string) {
  const [product] = await rows<{
    id: string; slug: string; title: string; description: string; categoryId: string;
    ratingAvg: number; ratingCount: number; soldCount: number;
    brandSlug: string | null; brandName: string | null; storeSlug: string; storeName: string;
  }>(sql`
    select p.id, p.slug, p.title, p.description, p.category_id as "categoryId",
           p.rating_avg as "ratingAvg", p.rating_count as "ratingCount", p.sold_count as "soldCount",
           b.slug as "brandSlug", b.name as "brandName", s.slug as "storeSlug", s.name as "storeName"
    from products p join stores s on s.id = p.store_id left join brands b on b.id = p.brand_id
    where ${VISIBLE} and p.slug = ${slug}`);
  if (!product) return null;

  const [variants, images, specs, axes, breadcrumb] = await Promise.all([
    rows<{
      id: string; sku: string; options: Record<string, string>; priceAmount: number; compareAtAmount: number | null;
      currency: string; dealAmount: number | null; dealEndsAt: Date | null; available: number; lowStockThreshold: number;
      isDefault: boolean;
    }>(sql`
      select pv.id, pv.sku, pv.options, pv.price_amount as "priceAmount", pv.compare_at_amount as "compareAtAmount",
             pv.currency, fd.deal_amount as "dealAmount", fd.ends_at as "dealEndsAt",
             coalesce(i.on_hand - i.reserved, 0)::int as available, coalesce(i.low_stock_threshold, 0) as "lowStockThreshold",
             pv.is_default as "isDefault"
      from product_variants pv
      left join inventory i on i.variant_id = pv.id
      left join lateral (
        select f.deal_amount, f.ends_at from flash_deals f
        where f.variant_id = pv.id and f.starts_at <= now() and f.ends_at > now() order by f.deal_amount limit 1
      ) fd on true
      where pv.product_id = ${product.id} and pv.is_active
      order by pv.position`),
    rows<{ storageKey: string; alt: string; variantId: string | null }>(sql`
      select m.storage_key as "storageKey", pi.alt, pi.variant_id as "variantId"
      from product_images pi join media_assets m on m.id = pi.media_asset_id and m.status <> 'failed'
      where pi.product_id = ${product.id} order by pi.position`),
    rows<{ nameTh: string; nameEn: string; value: string }>(sql`
      select a.name_th as "nameTh", a.name_en as "nameEn", v.value
      from product_attribute_values v join attributes a on a.id = v.attribute_id
      where v.product_id = ${product.id} order by a.sort_order`),
    rows<{ code: string; nameTh: string; nameEn: string }>(sql`
      select code, name_th as "nameTh", name_en as "nameEn" from attributes where is_variant_axis order by sort_order`),
    rows<CategoryRow>(sql`
      with recursive chain as (
        select c.*, 0 as depth from categories c where c.id = ${product.categoryId}
        union all select c.*, chain.depth + 1 from categories c join chain on c.id = chain.parent_id
      )
      select id, parent_id as "parentId", slug, name_th as "nameTh", name_en as "nameEn", icon
      from chain order by depth desc`),
  ]);
  return { product, variants, images, specs, axes, breadcrumb };
}

export type ProductBundle = NonNullable<Awaited<ReturnType<typeof productBySlug>>>;

export const activeBanners = () =>
  rows<{
    id: string; storageKey: string; titleTh: string; titleEn: string;
    subtitleTh: string | null; subtitleEn: string | null; href: string;
  }>(sql`
    select b.id, m.storage_key as "storageKey", b.title_th as "titleTh", b.title_en as "titleEn",
           b.subtitle_th as "subtitleTh", b.subtitle_en as "subtitleEn", b.href
    from banners b join media_assets m on m.id = b.media_asset_id
    where b.is_active and b.starts_at <= now() and (b.ends_at is null or b.ends_at > now())
    order by b.sort_order, b.created_at`);

/** Categories an admin marked popular, by popular_position (Phase 7B). */
export const popularCategoryIds = () =>
  rows<{ id: string }>(sql`select id from categories where is_popular order by popular_position, sort_order, name_en`);

export async function categoryWithParent(slug: string) {
  const [row] = await rows<CategoryRow & { pSlug: string | null; pId: string | null; pNameTh: string | null; pNameEn: string | null }>(sql`
    select c.id, c.parent_id as "parentId", c.slug, c.name_th as "nameTh", c.name_en as "nameEn", c.icon,
           p.id as "pId", p.slug as "pSlug", p.name_th as "pNameTh", p.name_en as "pNameEn"
    from categories c left join categories p on p.id = c.parent_id where c.slug = ${slug}`);
  return row ?? null;
}
export type CardRowList = CardRow[];

/** Slugs and last change (ISO, UTC) of every listed category and on-sale product, newest first. */
export async function sitemapEntries(maxProducts: number) {
  const [categories, products] = await Promise.all([
    rows<{ slug: string; updatedAt: string }>(sql`
      select c.slug, to_char(c.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "updatedAt" from categories c
      where exists (select 1 from products p join stores s on s.id = p.store_id where ${VISIBLE} and p.category_id = c.id)
         or c.parent_id is null
      order by c.slug`),
    rows<{ slug: string; updatedAt: string }>(sql`
      select p.slug, to_char(p.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "updatedAt" from products p join stores s on s.id = p.store_id
      where ${VISIBLE} order by p.updated_at desc limit ${maxProducts}`),
  ]);
  return { categories, products };
}
