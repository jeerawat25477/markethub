import { eq, sql } from "drizzle-orm";
import type { SellerMetaDto, SellerOverviewDto, SellerStoreDto, UpdateStoreBody } from "@repo/contracts";
import { db, schema } from "@repo/db";
import { audit } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { storage } from "../../lib/services";
import { rows } from "../cart/queries";

/** Who is acting and for which store; resolved on every seller request. */
export type SellerContext = { userId: string; storeId: string; storeStatus: "active" | "suspended" };

/**
 * The caller's store from store_members. No store → 403 `no_store`. A suspended store
 * can still be viewed but not changed (`write` = true → 403 `store_suspended`).
 */
export async function sellerContext(userId: string, write: boolean): Promise<SellerContext> {
  const [row] = await db
    .select({ storeId: schema.stores.id, status: schema.stores.status })
    .from(schema.storeMembers)
    .innerJoin(schema.stores, eq(schema.stores.id, schema.storeMembers.storeId))
    .where(eq(schema.storeMembers.userId, userId))
    .limit(1);
  if (!row) throw new DomainError("no_store", 403);
  if (write && row.status !== "active") throw new DomainError("store_suspended", 403);
  return { userId, storeId: row.storeId, storeStatus: row.status };
}

export async function getStore(ctx: SellerContext): Promise<SellerStoreDto> {
  const [row] = await db
    .select({ store: schema.stores, logoKey: schema.mediaAssets.storageKey, logoThumb: schema.mediaAssets.thumbKey })
    .from(schema.stores)
    .leftJoin(schema.mediaAssets, eq(schema.mediaAssets.id, schema.stores.logoMediaId))
    .where(eq(schema.stores.id, ctx.storeId));
  const s = row!.store;
  const logoKey = row!.logoThumb ?? row!.logoKey;
  return {
    id: s.id,
    slug: s.slug,
    name: s.name,
    description: s.description ?? "",
    status: s.status,
    logo: logoKey ? { url: storage.publicUrl(logoKey) } : null,
    shippingPolicy: s.shippingPolicy ?? "",
    returnPolicy: s.returnPolicy ?? "",
    contactEmail: s.contactEmail ?? "",
    contactPhone: s.contactPhone ?? "",
  };
}

export async function updateStore(ctx: SellerContext, body: UpdateStoreBody) {
  const set: Partial<typeof schema.stores.$inferInsert> = {};
  if (body.name !== undefined) set.name = body.name.trim();
  if (body.description !== undefined) set.description = body.description.trim() || null;
  if (body.shippingPolicy !== undefined) set.shippingPolicy = body.shippingPolicy.trim() || null;
  if (body.returnPolicy !== undefined) set.returnPolicy = body.returnPolicy.trim() || null;
  if (body.contactEmail !== undefined) set.contactEmail = body.contactEmail || null;
  if (body.contactPhone !== undefined) set.contactPhone = body.contactPhone || null;
  if (Object.keys(set).length) {
    await db.transaction(async (tx) => {
      await tx.update(schema.stores).set(set).where(eq(schema.stores.id, ctx.storeId));
      await audit(tx, { type: "user", id: ctx.userId }, "store.update", "store", ctx.storeId, { fields: Object.keys(set) });
    });
  }
  return getStore(ctx);
}

/** Categories, brands and attributes for the product form (platform data, Phase 7 edits it). */
export async function sellerMeta(): Promise<SellerMetaDto> {
  const categories = await rows<{ id: string; th: string; en: string; pth: string | null; pen: string | null }>(sql`
    select c.id, c.name_th as th, c.name_en as en, pc.name_th as pth, pc.name_en as pen
    from categories c left join categories pc on pc.id = c.parent_id
    where not exists (select 1 from categories ch where ch.parent_id = c.id)
    order by pc.sort_order nulls first, c.sort_order, c.name_th`);
  const brands = await db.select({ id: schema.brands.id, name: schema.brands.name }).from(schema.brands).orderBy(schema.brands.name);
  const attributes = await db.select().from(schema.attributes).orderBy(schema.attributes.sortOrder, schema.attributes.code);
  return {
    categories: categories.map((c) => ({ id: c.id, name: { th: c.th, en: c.en }, parent: { th: c.pth ?? "", en: c.pen ?? "" } })),
    brands,
    attributes: attributes.map((a) => ({ id: a.id, code: a.code, name: { th: a.nameTh, en: a.nameEn }, isVariantAxis: a.isVariantAxis })),
  };
}

export async function overview(ctx: SellerContext): Promise<SellerOverviewDto> {
  const counts = await rows<{ status: string; n: number }>(
    sql`select status, count(*)::int as n from products where store_id = ${ctx.storeId} group by status`,
  );
  const count = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
  const lowStock = await rows<{ productId: string; title: string; sku: string; available: number }>(sql`
    select p.id as "productId", p.title, pv.sku, (i.on_hand - i.reserved)::int as available
    from products p join product_variants pv on pv.product_id = p.id join inventory i on i.variant_id = pv.id
    where p.store_id = ${ctx.storeId} and p.status = 'active' and pv.is_active and i.on_hand - i.reserved <= i.low_stock_threshold
    order by available, p.title limit 10`);
  const [waiting] = await rows<{ toPack: number; toShip: number }>(sql`
    select count(*) filter (where so.fulfillment_status = 'unfulfilled')::int as "toPack",
           count(*) filter (where so.fulfillment_status = 'packed')::int as "toShip"
    from seller_orders so join orders o on o.id = so.order_id
    where so.store_id = ${ctx.storeId} and o.status in ('paid', 'processing')`);
  return {
    store: await getStore(ctx),
    counts: { draft: count("draft"), active: count("active"), archived: count("archived") },
    lowStock,
    orders: waiting!,
  };
}

