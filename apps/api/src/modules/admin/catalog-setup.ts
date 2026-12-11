/**
 * Categories, brands and attributes (Phase 7B). Slugs and codes are fixed once created
 * (they are in URLs and variant options); anything in use cannot be deleted (409 in_use).
 * Categories are two levels deep: a top level and its children.
 */
import { sql } from "drizzle-orm";
import type {
  AdminAttribute,
  AdminAttributeList,
  AdminBrandList,
  AdminCategory,
  AdminCategoryList,
  CreateAttributeBody,
  CreateBrandBody,
  CreateCategoryBody,
  UpdateAttributeBody,
  UpdateBrandBody,
  UpdateCategoryBody,
} from "@repo/contracts";
import { db } from "@repo/db";
import { audit } from "../../lib/audit";
import { DomainError, isUniqueViolation } from "../../lib/errors";
import { type Executor, rows } from "../cart/queries";
import { adminActor, like, paginate } from "./common";

/** Runs a write; a duplicate slug/code becomes 409 `taken`. */
async function unique<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("taken", 409);
    throw err;
  }
}

// ---- Categories ----

const CATEGORY = sql`
  select c.id, c.slug, c.name_th as "nameTh", c.name_en as "nameEn", c.icon, c.parent_id as "parentId",
    c.sort_order as "sortOrder", c.is_popular as "isPopular", c.popular_position as "popularPosition",
    (select count(*) from products p where p.category_id = c.id and p.deleted_at is null)::int as "productCount",
    (select count(*) from categories k where k.parent_id = c.id)::int as "childCount"
  from categories c`;

export async function listCategories(): Promise<AdminCategoryList> {
  const items = await rows<AdminCategory>(sql`${CATEGORY} order by coalesce((select sort_order from categories t where t.id = c.parent_id), c.sort_order),
    coalesce(c.parent_id, c.id), c.parent_id nulls first, c.sort_order, c.name_en`);
  return { items };
}

async function category(id: string, ex: Executor): Promise<AdminCategory> {
  const [c] = await rows<AdminCategory>(sql`${CATEGORY} where c.id = ${id}`, ex);
  if (!c) throw new DomainError("not_found", 404);
  return c;
}

/** A parent must be a top-level category, and a category with children cannot get a parent. */
async function checkParent(id: string | null, parentId: string | null | undefined, ex: Executor) {
  if (!parentId) return;
  if (parentId === id) throw new DomainError("bad_parent", 422);
  const [p] = await rows<{ parentId: string | null }>(sql`select parent_id as "parentId" from categories where id = ${parentId}`, ex);
  if (!p) throw new DomainError("bad_parent", 422);
  if (p.parentId) throw new DomainError("too_deep", 422);
  if (id) {
    const [k] = await rows<{ n: number }>(sql`select count(*)::int as n from categories where parent_id = ${id}`, ex);
    if (k!.n > 0) throw new DomainError("too_deep", 422);
  }
}

export function createCategory(adminId: string, body: CreateCategoryBody) {
  return unique(() =>
    db.transaction(async (tx) => {
      await checkParent(null, body.parentId, tx);
      const [c] = await rows<{ id: string }>(sql`
        insert into categories (slug, name_th, name_en, icon, parent_id, sort_order)
        values (${body.slug}, ${body.nameTh.trim()}, ${body.nameEn.trim()}, ${body.icon ?? null}, ${body.parentId ?? null}, ${body.sortOrder ?? 0})
        returning id`, tx);
      await audit(tx, adminActor(adminId), "category.create", "category", c!.id, { slug: body.slug });
      return category(c!.id, tx);
    }),
  );
}

export function updateCategory(adminId: string, id: string, body: UpdateCategoryBody) {
  return db.transaction(async (tx) => {
    const before = await category(id, tx);
    if (body.parentId !== undefined) await checkParent(id, body.parentId, tx);
    await tx.execute(sql`
      update categories set
        name_th = ${body.nameTh?.trim() ?? before.nameTh}, name_en = ${body.nameEn?.trim() ?? before.nameEn},
        icon = ${body.icon === undefined ? before.icon : body.icon},
        parent_id = ${body.parentId === undefined ? before.parentId : body.parentId},
        sort_order = ${body.sortOrder ?? before.sortOrder},
        is_popular = ${body.isPopular ?? before.isPopular}, popular_position = ${body.popularPosition ?? before.popularPosition},
        updated_at = now()
      where id = ${id}`);
    await audit(tx, adminActor(adminId), "category.update", "category", id, { changes: body });
    return category(id, tx);
  });
}

export function deleteCategory(adminId: string, id: string) {
  return db.transaction(async (tx) => {
    const c = await category(id, tx);
    if (c.productCount > 0 || c.childCount > 0) throw new DomainError("in_use", 409);
    await tx.execute(sql`delete from categories where id = ${id}`);
    await audit(tx, adminActor(adminId), "category.delete", "category", id, { slug: c.slug });
  });
}

// ---- Brands ----

const BRAND = sql`select b.id, b.slug, b.name,
  (select count(*) from products p where p.brand_id = b.id and p.deleted_at is null)::int as "productCount" from brands b`;

export async function listBrands(query: { q?: string; page?: number }): Promise<AdminBrandList> {
  const term = like(query.q);
  const where = term ? sql`where b.name ilike ${term} or b.slug ilike ${term}` : sql``;
  const pg = await paginate(sql`from brands b ${where}`, query.page);
  const items = await rows<AdminBrandList["items"][number]>(sql`${BRAND} ${where} order by b.name, b.id limit ${pg.limit} offset ${pg.offset}`);
  return { items, page: pg.page, pageCount: pg.pageCount, total: pg.total };
}

async function brand(id: string, ex: Executor) {
  const [b] = await rows<AdminBrandList["items"][number]>(sql`${BRAND} where b.id = ${id}`, ex);
  if (!b) throw new DomainError("not_found", 404);
  return b;
}

export function createBrand(adminId: string, body: CreateBrandBody) {
  return unique(() =>
    db.transaction(async (tx) => {
      const [b] = await rows<{ id: string }>(sql`insert into brands (slug, name) values (${body.slug}, ${body.name.trim()}) returning id`, tx);
      await audit(tx, adminActor(adminId), "brand.create", "brand", b!.id, { slug: body.slug });
      return brand(b!.id, tx);
    }),
  );
}

export function updateBrand(adminId: string, id: string, body: UpdateBrandBody) {
  return db.transaction(async (tx) => {
    const before = await brand(id, tx);
    await tx.execute(sql`update brands set name = ${body.name.trim()}, updated_at = now() where id = ${id}`);
    await audit(tx, adminActor(adminId), "brand.update", "brand", id, { from: before.name, to: body.name.trim() });
    return brand(id, tx);
  });
}

export function deleteBrand(adminId: string, id: string) {
  return db.transaction(async (tx) => {
    const b = await brand(id, tx);
    if (b.productCount > 0) throw new DomainError("in_use", 409);
    await tx.execute(sql`delete from brands where id = ${id}`);
    await audit(tx, adminActor(adminId), "brand.delete", "brand", id, { slug: b.slug });
  });
}

// ---- Attributes ----

const ATTRIBUTE = sql`select a.id, a.code, a.name_th as "nameTh", a.name_en as "nameEn", a.is_variant_axis as "isVariantAxis", a.sort_order as "sortOrder",
  ((select count(*) from product_attribute_values v where v.attribute_id = a.id)
   + (select count(*) from product_variants pv where pv.options ? a.code))::int as usage
  from attributes a`;

export async function listAttributes(): Promise<AdminAttributeList> {
  return { items: await rows<AdminAttribute>(sql`${ATTRIBUTE} order by a.sort_order, a.code`) };
}

async function attribute(id: string, ex: Executor) {
  const [a] = await rows<AdminAttribute>(sql`${ATTRIBUTE} where a.id = ${id}`, ex);
  if (!a) throw new DomainError("not_found", 404);
  return a;
}

export function createAttribute(adminId: string, body: CreateAttributeBody) {
  return unique(() =>
    db.transaction(async (tx) => {
      const [a] = await rows<{ id: string }>(sql`
        insert into attributes (code, name_th, name_en, is_variant_axis, sort_order)
        values (${body.code}, ${body.nameTh.trim()}, ${body.nameEn.trim()}, ${body.isVariantAxis}, ${body.sortOrder ?? 0}) returning id`, tx);
      await audit(tx, adminActor(adminId), "attribute.create", "attribute", a!.id, { code: body.code });
      return attribute(a!.id, tx);
    }),
  );
}

export function updateAttribute(adminId: string, id: string, body: UpdateAttributeBody) {
  return db.transaction(async (tx) => {
    const before = await attribute(id, tx);
    // Switching a used attribute between "option" and "property" would strand its data
    if (body.isVariantAxis !== undefined && body.isVariantAxis !== before.isVariantAxis && before.usage > 0) throw new DomainError("in_use", 409);
    await tx.execute(sql`
      update attributes set name_th = ${body.nameTh?.trim() ?? before.nameTh}, name_en = ${body.nameEn?.trim() ?? before.nameEn},
        is_variant_axis = ${body.isVariantAxis ?? before.isVariantAxis}, sort_order = ${body.sortOrder ?? before.sortOrder}
      where id = ${id}`);
    await audit(tx, adminActor(adminId), "attribute.update", "attribute", id, { changes: body });
    return attribute(id, tx);
  });
}

export function deleteAttribute(adminId: string, id: string) {
  return db.transaction(async (tx) => {
    const a = await attribute(id, tx);
    if (a.usage > 0) throw new DomainError("in_use", 409);
    await tx.execute(sql`delete from attributes where id = ${id}`);
    await audit(tx, adminActor(adminId), "attribute.delete", "attribute", id, { code: a.code });
  });
}
