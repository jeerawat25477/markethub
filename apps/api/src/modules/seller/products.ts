/**
 * Products of the signed-in seller's store. Every query is scoped to `storeId`: another
 * store's product looks the same as a missing one (404).
 */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type {
  AdjustStockBody,
  CreateProductBody,
  CreateVariantBody,
  PublishIssue,
  SellerProductDetail,
  SellerProductList,
  SellerProductStatus,
  UpdateProductBody,
  UpdateVariantBody,
} from "@repo/contracts";
import { buildSearchText, db, escapeLike, normalizeSearch, schema, stock } from "@repo/db";
import { audit } from "../../lib/audit";
import { DomainError, isUniqueViolation } from "../../lib/errors";
import { storage } from "../../lib/services";
import { type Executor, rows } from "../cart/queries";
import { lowStockCheck } from "../notifications/notify";
import { canTransition } from "../orders/state";
import type { SellerContext } from "./store";

export const PRODUCTS_PAGE_SIZE = 20;
const p = schema.products;
const v = schema.productVariants;
const money = (amount: number) => ({ amount, currency: "THB" as const });
const url = (key: string | null) => (key ? storage.publicUrl(key) : null);

/** Lowercase ASCII words from the title plus a random suffix; Thai-only titles get "p-<suffix>". */
export function productSlug(title: string, random = Math.random().toString(36).slice(2, 8)): string {
  const words = title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return `${words || "p"}-${random}`;
}

/** What still stops a product from going on sale. */
export function publishIssues(input: { activeVariants: number; images: number; storeActive: boolean }): PublishIssue[] {
  const issues: PublishIssue[] = [];
  if (!input.storeActive) issues.push("store_suspended");
  if (input.activeVariants === 0) issues.push("no_variant");
  if (input.images === 0) issues.push("no_image");
  return issues;
}

async function ownProduct(ctx: SellerContext, id: string, ex: Executor = db, lock = false) {
  const q = ex.select().from(p).where(and(eq(p.id, id), eq(p.storeId, ctx.storeId))).limit(1);
  const [row] = lock ? await q.for("update") : await q;
  if (!row) throw new DomainError("not_found", 404);
  return row;
}

async function ownVariant(ctx: SellerContext, variantId: string, ex: Executor = db) {
  const [row] = await ex
    .select({ variant: v, productId: p.id, productStatus: p.status })
    .from(v)
    .innerJoin(p, eq(p.id, v.productId))
    .where(and(eq(v.id, variantId), eq(p.storeId, ctx.storeId)))
    .limit(1)
    .for("update", { of: v });
  if (!row) throw new DomainError("not_found", 404);
  return row;
}

async function assertLeafCategory(categoryId: string, ex: Executor) {
  const [cat] = await rows<{ leaf: boolean }>(
    sql`select not exists (select 1 from categories c where c.parent_id = ${categoryId}) as leaf from categories where id = ${categoryId}`,
    ex,
  );
  if (!cat) throw new DomainError("unknown_category", 422);
  if (!cat.leaf) throw new DomainError("category_not_leaf", 422);
}

async function assertBrand(brandId: string | null | undefined, ex: Executor) {
  if (!brandId) return;
  const [b] = await ex.select({ id: schema.brands.id }).from(schema.brands).where(eq(schema.brands.id, brandId));
  if (!b) throw new DomainError("unknown_brand", 422);
}

/** Rebuilds products.search_text from title, brand, SKUs and category names (ADR-012). */
export async function refreshSearchText(productId: string, ex: Executor) {
  const [row] = await rows<{ title: string; brand: string | null; skus: string[] | null; names: string[] }>(
    sql`select p.title, b.name as brand,
          (select array_agg(sku order by position) from product_variants where product_id = p.id) as skus,
          array_remove(array[c.name_th, c.name_en, pc.name_th, pc.name_en], null) as names
        from products p
        join categories c on c.id = p.category_id
        left join categories pc on pc.id = c.parent_id
        left join brands b on b.id = p.brand_id
        where p.id = ${productId}`,
    ex,
  );
  if (!row) return;
  const searchText = buildSearchText({ title: row.title, brand: row.brand, skus: row.skus ?? [], categoryNames: row.names });
  await ex.update(p).set({ searchText }).where(eq(p.id, productId));
}

// ---- Reading ----

export async function listProducts(ctx: SellerContext, query: { q?: string; status?: SellerProductStatus; page: number }): Promise<SellerProductList> {
  const term = query.q ? normalizeSearch(query.q) : "";
  const where = sql`p.store_id = ${ctx.storeId}
    ${query.status ? sql`and p.status = ${query.status}` : sql`and p.status <> 'archived'`}
    ${term ? sql`and p.search_text ilike ${`%${escapeLike(term)}%`}` : sql``}`;
  const [{ total }] = (await rows<{ total: number }>(sql`select count(*)::int as total from products p where ${where}`)) as [{ total: number }];
  const pageCount = Math.max(1, Math.ceil(total / PRODUCTS_PAGE_SIZE));
  const page = Math.min(query.page, pageCount);
  const items = await rows<{
    id: string; slug: string; title: string; status: SellerProductStatus; imageKey: string | null; thumbKey: string | null;
    variantCount: number; priceMin: number | null; available: number; lowStock: boolean; updatedAt: Date;
  }>(sql`
    select p.id, p.slug, p.title, p.status, p.updated_at as "updatedAt",
      img.storage_key as "imageKey", img.thumb_key as "thumbKey",
      coalesce(vs.count, 0)::int as "variantCount", vs.price_min as "priceMin",
      coalesce(vs.available, 0)::int as available, coalesce(vs.low, false) as "lowStock"
    from products p
    left join lateral (
      select m.storage_key, m.thumb_key from product_images pi join media_assets m on m.id = pi.media_asset_id
      where pi.product_id = p.id order by pi.position, pi.id limit 1
    ) img on true
    left join lateral (
      select count(*) as count, min(pv.price_amount) filter (where pv.is_active) as price_min,
        sum(i.on_hand - i.reserved) filter (where pv.is_active) as available,
        bool_or(pv.is_active and i.on_hand - i.reserved <= i.low_stock_threshold) as low
      from product_variants pv join inventory i on i.variant_id = pv.id where pv.product_id = p.id
    ) vs on true
    where ${where}
    order by p.updated_at desc, p.id
    limit ${PRODUCTS_PAGE_SIZE} offset ${(page - 1) * PRODUCTS_PAGE_SIZE}`);
  return {
    items: items.map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      status: r.status,
      image: url(r.thumbKey ?? r.imageKey),
      variantCount: r.variantCount,
      priceMin: r.priceMin === null ? null : money(Number(r.priceMin)),
      available: r.available,
      lowStock: r.lowStock,
      updatedAt: new Date(r.updatedAt).toISOString(),
    })),
    page,
    pageCount,
    total,
  };
}

export async function getProduct(ctx: SellerContext, id: string, ex: Executor = db): Promise<SellerProductDetail> {
  const product = await ownProduct(ctx, id, ex);
  const variants = await rows<{
    id: string; sku: string; options: Record<string, string>; price: number; compareAt: number | null; isActive: boolean;
    onHand: number; reserved: number; lowStockThreshold: number;
  }>(
    sql`select pv.id, pv.sku, pv.options, pv.price_amount as price, pv.compare_at_amount as "compareAt", pv.is_active as "isActive",
          i.on_hand as "onHand", i.reserved, i.low_stock_threshold as "lowStockThreshold"
        from product_variants pv join inventory i on i.variant_id = pv.id
        where pv.product_id = ${id} order by pv.position, pv.created_at`,
    ex,
  );
  const images = await ex
    .select({ id: schema.productImages.id, alt: schema.productImages.alt, position: schema.productImages.position, key: schema.mediaAssets.storageKey, thumbKey: schema.mediaAssets.thumbKey, status: schema.mediaAssets.status })
    .from(schema.productImages)
    .innerJoin(schema.mediaAssets, eq(schema.mediaAssets.id, schema.productImages.mediaAssetId))
    .where(eq(schema.productImages.productId, id))
    .orderBy(asc(schema.productImages.position), asc(schema.productImages.id));
  const attributes = await ex
    .select({ attributeId: schema.productAttributeValues.attributeId, value: schema.productAttributeValues.value })
    .from(schema.productAttributeValues)
    .where(eq(schema.productAttributeValues.productId, id));
  return {
    id: product.id,
    slug: product.slug,
    title: product.title,
    description: product.description,
    status: product.status,
    categoryId: product.categoryId,
    brandId: product.brandId,
    attributes,
    variants: variants.map((r) => ({
      id: r.id,
      sku: r.sku,
      options: r.options,
      price: money(r.price),
      compareAt: r.compareAt === null ? null : money(r.compareAt),
      isActive: r.isActive,
      onHand: r.onHand,
      reserved: r.reserved,
      available: r.onHand - r.reserved,
      lowStockThreshold: r.lowStockThreshold,
    })),
    images: images.map((i) => ({ id: i.id, url: url(i.key)!, thumbUrl: url(i.thumbKey), alt: i.alt, status: i.status, position: i.position })),
    rejectReason: product.status === "rejected" ? product.rejectReason : null,
    submittedAt: product.submittedAt?.toISOString() ?? null,
    publishIssues: publishIssues({
      activeVariants: variants.filter((r) => r.isActive).length,
      images: images.filter((i) => i.status !== "failed").length,
      storeActive: ctx.storeStatus === "active",
    }),
    updatedAt: product.updatedAt.toISOString(),
  };
}

// ---- Writing ----

const actor = (ctx: SellerContext) => ({ type: "user" as const, id: ctx.userId });

export async function createProduct(ctx: SellerContext, body: CreateProductBody) {
  return db.transaction(async (tx) => {
    await assertLeafCategory(body.categoryId, tx);
    await assertBrand(body.brandId, tx);
    const [row] = await tx
      .insert(p)
      .values({
        storeId: ctx.storeId,
        slug: productSlug(body.title),
        title: body.title.trim(),
        description: body.description.trim(),
        categoryId: body.categoryId,
        brandId: body.brandId,
        status: "draft",
      })
      .returning({ id: p.id });
    await refreshSearchText(row!.id, tx);
    await audit(tx, actor(ctx), "product.create", "product", row!.id, { title: body.title });
    return { id: row!.id };
  });
}

export async function updateProduct(ctx: SellerContext, id: string, body: UpdateProductBody) {
  return db.transaction(async (tx) => {
    const before = await ownProduct(ctx, id, tx, true);
    if (before.status === "archived") throw new DomainError("archived", 409);
    if (body.categoryId) await assertLeafCategory(body.categoryId, tx);
    if (body.brandId !== undefined) await assertBrand(body.brandId, tx);
    const set: Partial<typeof p.$inferInsert> = {};
    if (body.title !== undefined) set.title = body.title.trim();
    if (body.description !== undefined) set.description = body.description.trim();
    if (body.categoryId !== undefined) set.categoryId = body.categoryId;
    if (body.brandId !== undefined) set.brandId = body.brandId;
    if (Object.keys(set).length) await tx.update(p).set(set).where(eq(p.id, id));
    if (body.attributes) {
      const ids = [...new Set(body.attributes.map((a) => a.attributeId))];
      if (ids.length !== body.attributes.length) throw new DomainError("duplicate_attribute", 422);
      if (ids.length) {
        const known = await tx.select({ id: schema.attributes.id }).from(schema.attributes).where(inArray(schema.attributes.id, ids));
        if (known.length !== ids.length) throw new DomainError("unknown_attribute", 422);
      }
      await tx.delete(schema.productAttributeValues).where(eq(schema.productAttributeValues.productId, id));
      if (ids.length) await tx.insert(schema.productAttributeValues).values(body.attributes.map((a) => ({ productId: id, attributeId: a.attributeId, value: a.value.trim() })));
    } else if (!Object.keys(set).length) {
      await tx.update(p).set({ updatedAt: new Date() }).where(eq(p.id, id));
    }
    await refreshSearchText(id, tx);
    return getProduct(ctx, id, tx);
  });
}

const SELLER_ACTION = { pending_review: "submit", draft: "unpublish", archived: "archive" } as const;

/**
 * The seller's moves (ADR-045): submit for review (draft|rejected → pending_review, checks
 * publishIssues), take back to draft (withdraw a submission, unpublish, restore from archive)
 * and archive. Going live is an admin decision (modules/admin/products.ts).
 */
export async function setStatus(ctx: SellerContext, id: string, to: "pending_review" | "draft" | "archived") {
  return db.transaction(async (tx) => {
    const product = await ownProduct(ctx, id, tx, true);
    const from = product.status;
    if (from === to) return getProduct(ctx, id, tx);
    if (!canTransition("product", from, to)) throw new DomainError("invalid_transition", 409);
    if (to === "pending_review") {
      const detail = await getProduct(ctx, id, tx);
      if (detail.publishIssues.length) throw new DomainError(`cannot_publish:${detail.publishIssues.join(",")}`, 422);
    }
    await tx
      .update(p)
      .set({ status: to, rejectReason: null, ...(to === "pending_review" ? { submittedAt: new Date(), reviewedAt: null, reviewedBy: null } : {}) })
      .where(eq(p.id, id));
    await audit(tx, actor(ctx), `product.${SELLER_ACTION[to]}`, "product", id, { from, to });
    return getProduct(ctx, id, tx);
  });
}

async function assertOptionsFree(productId: string, options: Record<string, string>, exceptId: string | null, ex: Executor) {
  const clash = await rows<{ id: string }>(
    sql`select id from product_variants where product_id = ${productId} and options = ${JSON.stringify(options)}::jsonb
        ${exceptId ? sql`and id <> ${exceptId}` : sql``} limit 1`,
    ex,
  );
  if (clash.length) throw new DomainError("duplicate_options", 409);
}

async function assertAxes(options: Record<string, string>, ex: Executor) {
  const codes = Object.keys(options);
  if (!codes.length) return;
  const axes = await ex.select({ code: schema.attributes.code }).from(schema.attributes).where(and(inArray(schema.attributes.code, codes), eq(schema.attributes.isVariantAxis, true)));
  if (axes.length !== codes.length) throw new DomainError("unknown_option", 422);
}

const trimOptions = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, val]) => [k, val.trim()]));

export async function createVariant(ctx: SellerContext, productId: string, body: CreateVariantBody) {
  if (body.compareAt !== null && body.compareAt <= body.price) throw new DomainError("compare_at_not_above_price", 422);
  try {
    return await db.transaction(async (tx) => {
      const product = await ownProduct(ctx, productId, tx, true);
      if (product.status === "archived") throw new DomainError("archived", 409);
      const options = trimOptions(body.options);
      await assertAxes(options, tx);
      await assertOptionsFree(productId, options, null, tx);
      const [{ count }] = (await rows<{ count: number }>(sql`select count(*)::int as count from product_variants where product_id = ${productId}`, tx)) as [{ count: number }];
      const [row] = await tx
        .insert(v)
        .values({ productId, sku: body.sku, options, priceAmount: body.price, compareAtAmount: body.compareAt, isDefault: count === 0, position: count })
        .returning({ id: v.id });
      await tx.insert(schema.inventory).values({ variantId: row!.id, onHand: 0, lowStockThreshold: body.lowStockThreshold ?? 5 });
      if (body.stock > 0) await stock.adjust(tx, row!.id, { set: body.stock }, "adjust", "initial stock");
      await refreshSearchText(productId, tx);
      await audit(tx, actor(ctx), "variant.create", "product_variant", row!.id, { sku: body.sku, price: body.price, stock: body.stock });
      return getProduct(ctx, productId, tx);
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("sku_taken", 409);
    throw err;
  }
}

export async function updateVariant(ctx: SellerContext, variantId: string, body: UpdateVariantBody) {
  try {
    return await db.transaction(async (tx) => {
      const { variant, productId, productStatus } = await ownVariant(ctx, variantId, tx);
      if (productStatus === "archived") throw new DomainError("archived", 409);
      const price = body.price ?? variant.priceAmount;
      const compareAt = body.compareAt !== undefined ? body.compareAt : variant.compareAtAmount;
      if (compareAt !== null && compareAt <= price) throw new DomainError("compare_at_not_above_price", 422);
      const set: Partial<typeof v.$inferInsert> = {};
      if (body.sku !== undefined) set.sku = body.sku;
      if (body.options !== undefined) {
        const options = trimOptions(body.options);
        await assertAxes(options, tx);
        await assertOptionsFree(productId, options, variantId, tx);
        set.options = options;
      }
      if (body.price !== undefined) set.priceAmount = body.price;
      if (body.compareAt !== undefined) set.compareAtAmount = body.compareAt;
      if (body.isActive !== undefined) set.isActive = body.isActive;
      if (Object.keys(set).length) await tx.update(v).set(set).where(eq(v.id, variantId));
      if (body.lowStockThreshold !== undefined) {
        await tx.update(schema.inventory).set({ lowStockThreshold: body.lowStockThreshold }).where(eq(schema.inventory.variantId, variantId));
      }
      // A live product must keep one variant on sale
      if (body.isActive === false && productStatus === "active") {
        const [{ left }] = (await rows<{ left: number }>(sql`select count(*)::int as left from product_variants where product_id = ${productId} and is_active`, tx)) as [{ left: number }];
        if (left === 0) throw new DomainError("last_active_variant", 409);
      }
      if (body.sku !== undefined) await refreshSearchText(productId, tx);
      const priceChanged = (body.price !== undefined && body.price !== variant.priceAmount) || (body.compareAt !== undefined && body.compareAt !== variant.compareAtAmount);
      if (priceChanged) {
        await audit(tx, actor(ctx), "variant.price", "product_variant", variantId, {
          from: { price: variant.priceAmount, compareAt: variant.compareAtAmount },
          to: { price, compareAt },
        });
      }
      if (body.isActive !== undefined && body.isActive !== variant.isActive) {
        await audit(tx, actor(ctx), body.isActive ? "variant.activate" : "variant.deactivate", "product_variant", variantId, {});
      }
      await tx.update(p).set({ updatedAt: new Date() }).where(eq(p.id, productId));
      return getProduct(ctx, productId, tx);
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("sku_taken", 409);
    throw err;
  }
}

export async function adjustStock(ctx: SellerContext, variantId: string, body: AdjustStockBody) {
  if (body.mode === "set" && body.quantity < 0) throw new DomainError("negative", 422);
  return db.transaction(async (tx) => {
    const { productId } = await ownVariant(ctx, variantId, tx);
    const note = body.note?.trim() || null;
    const result = await stock.adjust(tx, variantId, body.mode === "set" ? { set: body.quantity } : { add: body.quantity }, "adjust", note);
    if (!result.ok) throw new DomainError(result.reason, result.reason === "not_found" ? 404 : 409);
    if (result.delta !== 0) {
      await audit(tx, actor(ctx), "stock.adjust", "product_variant", variantId, { delta: result.delta, onHand: result.onHand, note });
      await tx.update(p).set({ updatedAt: new Date() }).where(eq(p.id, productId));
    }
    if (result.delta < 0) await lowStockCheck(tx, [variantId]);
    return getProduct(ctx, productId, tx);
  });
}
