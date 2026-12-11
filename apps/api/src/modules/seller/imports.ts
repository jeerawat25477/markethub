/**
 * CSV product imports. The seller uploads the file (presigned PUT), the API queues an
 * import, and the worker asks the API to run it (signed internal call, ADR-034), so all
 * catalog writes stay in the API. Rows are checked first; good rows are written product by
 * product, and every bad cell ends up in the report.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { type CreateImportBody, type ImportDto, parseCsv, toCsv } from "@repo/contracts";
import { db, schema, stock } from "@repo/db";
import type { ImportError } from "@repo/db/schema";
import { audit } from "../../lib/audit";
import { DomainError, isUniqueViolation } from "../../lib/errors";
import { enqueueOutbox } from "../../lib/outbox";
import { storage } from "../../lib/services";
import { rows, type Tx } from "../cart/queries";
import { ImportFileError, type ImportLookups, type ImportProduct, planImport } from "./import-rows";
import { lowStockCheck } from "../notifications/notify";
import { checkUpload } from "./media";
import { refreshSearchText } from "./products";
import type { SellerContext } from "./store";

const t = schema.productImports;
/** Errors kept on the row (the report is built from these). */
const MAX_STORED_ERRORS = 2000;

type Row = typeof t.$inferSelect;
const toDto = (r: Row): ImportDto => ({
  id: r.id,
  fileName: r.fileName,
  status: r.status,
  totalRows: r.totalRows,
  createdCount: r.createdCount,
  updatedCount: r.updatedCount,
  errorCount: r.errorCount,
  errors: r.errors.slice(0, 50),
  failureReason: r.failureReason,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

export async function createImport(ctx: SellerContext, body: CreateImportBody) {
  await checkUpload(ctx, body.key, "import_csv");
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(t).values({ storeId: ctx.storeId, createdBy: ctx.userId, fileKey: body.key, fileName: body.fileName.trim() }).returning();
    await enqueueOutbox("catalog.import", { importId: row!.id }, tx);
    return toDto(row!);
  });
}

export async function listImports(ctx: SellerContext) {
  const items = await db.select().from(t).where(eq(t.storeId, ctx.storeId)).orderBy(desc(t.createdAt)).limit(20);
  return { items: items.map(toDto) };
}

async function ownImport(ctx: SellerContext, id: string) {
  const [row] = await db.select().from(t).where(and(eq(t.id, id), eq(t.storeId, ctx.storeId)));
  if (!row) throw new DomainError("not_found", 404);
  return row;
}

export const getImport = async (ctx: SellerContext, id: string) => toDto(await ownImport(ctx, id));

/** The error report: one line per bad cell. */
export async function errorReport(ctx: SellerContext, id: string) {
  const row = await ownImport(ctx, id);
  return toCsv([["row", "column", "message"], ...row.errors.map((e) => [e.row, e.column ?? "", e.message])]);
}

/** A file sellers can fill in: header plus two example rows. */
export function templateCsv() {
  return toCsv([
    ["handle", "title", "category", "brand", "description", "sku", "color", "size", "price", "compare_at", "stock"],
    ["basic-tee", "เสื้อยืดคอกลม", "men-clothing", "", "ผ้าฝ้าย 100%", "BASIC-TEE-BLK-M", "ดำ", "M", "199.00", "290.00", "20"],
    ["basic-tee", "เสื้อยืดคอกลม", "men-clothing", "", "ผ้าฝ้าย 100%", "BASIC-TEE-BLK-L", "ดำ", "L", "199.00", "290.00", "15"],
  ]);
}

async function loadLookups(storeId: string, handles: string[], skus: string[]): Promise<ImportLookups> {
  const categories = await rows<{ slug: string; id: string }>(
    sql`select c.slug, c.id from categories c where not exists (select 1 from categories ch where ch.parent_id = c.id)`,
  );
  const brands = await db.select({ id: schema.brands.id, slug: schema.brands.slug, name: schema.brands.name }).from(schema.brands);
  const products = handles.length
    ? await db.select({ slug: schema.products.slug, id: schema.products.id, storeId: schema.products.storeId }).from(schema.products).where(inArray(schema.products.slug, handles))
    : [];
  const variants = skus.length
    ? await db
        .select({ sku: schema.productVariants.sku, id: schema.productVariants.id, productId: schema.products.id, storeId: schema.products.storeId })
        .from(schema.productVariants)
        .innerJoin(schema.products, eq(schema.products.id, schema.productVariants.productId))
        .where(inArray(schema.productVariants.sku, skus))
    : [];
  return {
    categories: new Map(categories.map((c) => [c.slug, c.id])),
    brands: new Map(brands.flatMap((b) => [[b.slug, b.id] as const, [b.name.toLowerCase(), b.id] as const])),
    handles: new Map(products.map((p) => [p.slug, { storeId: p.storeId, productId: p.id }])),
    skus: new Map(variants.map((v) => [v.sku, { storeId: v.storeId, productId: v.productId, variantId: v.id }])),
  };
}

type Counts = { created: number; updated: number; prices: { sku: string; from: number; to: number }[] };

/** Writes one product and its variants; a failing variant (savepoint) becomes a row error. */
async function writeProduct(tx: Tx, storeId: string, p: ImportProduct, errors: ImportError[], counts: Counts) {
  let productId = p.productId;
  if (productId) {
    const [own] = await tx
      .select({ id: schema.products.id })
      .from(schema.products)
      .where(and(eq(schema.products.id, productId), eq(schema.products.storeId, storeId)))
      .for("update");
    if (!own) throw new DomainError("handle_taken", 409);
    await tx
      .update(schema.products)
      .set({ title: p.title, description: p.description, categoryId: p.categoryId, brandId: p.brandId })
      .where(eq(schema.products.id, productId));
  } else {
    const [created] = await tx
      .insert(schema.products)
      .values({ storeId, slug: p.handle, title: p.title, description: p.description, categoryId: p.categoryId, brandId: p.brandId, status: "draft" })
      .returning({ id: schema.products.id });
    productId = created!.id;
  }
  for (const v of p.variants) {
    try {
      await tx.transaction(async (sp) => {
        const clash = await rows<{ id: string }>(
          sql`select id from product_variants where product_id = ${productId} and options = ${JSON.stringify(v.options)}::jsonb
              ${v.variantId ? sql`and id <> ${v.variantId}` : sql``} limit 1`,
          sp,
        );
        if (clash.length) throw new DomainError("duplicate_options", 409);
        let variantId = v.variantId;
        if (variantId) {
          const [before] = await sp.select({ price: schema.productVariants.priceAmount }).from(schema.productVariants).where(eq(schema.productVariants.id, variantId)).for("update");
          await sp
            .update(schema.productVariants)
            .set({ options: v.options, priceAmount: v.price, compareAtAmount: v.compareAt })
            .where(eq(schema.productVariants.id, variantId));
          if (before && before.price !== v.price) counts.prices.push({ sku: v.sku, from: before.price, to: v.price });
        } else {
          const [{ n }] = (await rows<{ n: number }>(sql`select count(*)::int as n from product_variants where product_id = ${productId}`, sp)) as [{ n: number }];
          const [created] = await sp
            .insert(schema.productVariants)
            .values({ productId: productId!, sku: v.sku, options: v.options, priceAmount: v.price, compareAtAmount: v.compareAt, isDefault: n === 0, position: n })
            .returning({ id: schema.productVariants.id });
          variantId = created!.id;
          await sp.insert(schema.inventory).values({ variantId, onHand: 0 });
        }
        const result = await stock.adjust(sp, variantId, { set: v.stock }, "import", "csv import");
        if (!result.ok) throw new DomainError(result.reason, 409);
        if (result.delta < 0) await lowStockCheck(sp, [variantId]);
        if (v.variantId) counts.updated += 1;
        else counts.created += 1;
      });
    } catch (err) {
      const message =
        err instanceof DomainError
          ? err.code === "below_reserved"
            ? "stock is below what unpaid orders hold"
            : err.code === "duplicate_options"
              ? "another variant of this product has the same colour/size"
              : err.code
          : isUniqueViolation(err)
            ? "SKU is already taken"
            : "could not save this row";
      if (!(err instanceof DomainError) && !isUniqueViolation(err)) console.error("[import] row failed", err);
      errors.push({ row: v.row, column: err instanceof DomainError && err.code === "below_reserved" ? "stock" : "sku", message });
    }
  }
  await refreshSearchText(productId!, tx);
}

/**
 * Runs a queued import (called by the worker). Safe to call again: a finished import is
 * returned as is, and re-running a half-done one updates what the first run created.
 */
export async function runImport(importId: string) {
  const [claimed] = await db
    .update(t)
    .set({ status: "processing" })
    .where(and(eq(t.id, importId), inArray(t.status, ["queued", "processing"])))
    .returning();
  if (!claimed) {
    const [done] = await db.select().from(t).where(eq(t.id, importId));
    if (!done) throw new DomainError("not_found", 404);
    return { status: done.status };
  }
  const finish = async (set: Partial<typeof t.$inferInsert>) => {
    await db.update(t).set(set).where(eq(t.id, importId));
    return { status: set.status };
  };

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await storage.read(claimed.fileKey));
  } catch {
    return finish({ status: "failed", failureReason: "unreadable_file" });
  }
  const parsed = parseCsv(text);
  const handleCol = (parsed[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (name: string) => handleCol.indexOf(name);
  const handles = [...new Set(parsed.slice(1).map((r) => (r[col("handle")] ?? "").trim().toLowerCase()).filter(Boolean))];
  const skus = [...new Set(parsed.slice(1).map((r) => (r[col("sku")] ?? "").trim().toUpperCase()).filter(Boolean))];

  let plan;
  try {
    plan = planImport(parsed, claimed.storeId, await loadLookups(claimed.storeId, handles.slice(0, 2000), skus.slice(0, 2000)));
  } catch (err) {
    if (err instanceof ImportFileError) return finish({ status: "failed", failureReason: err.message });
    throw err;
  }

  const errors: ImportError[] = [...plan.errors];
  const counts: Counts = { created: 0, updated: 0, prices: [] };
  for (const product of plan.products) {
    try {
      await db.transaction((tx) => writeProduct(tx, claimed.storeId, product, errors, counts));
    } catch (err) {
      const message = isUniqueViolation(err) || (err instanceof DomainError && err.code === "handle_taken") ? "handle is already taken" : "could not save this product";
      if (message === "could not save this product") console.error("[import] product failed", err);
      for (const v of product.variants) errors.push({ row: v.row, column: "handle", message });
    }
  }
  errors.sort((a, b) => a.row - b.row);
  await audit(db, claimed.createdBy ? { type: "user", id: claimed.createdBy } : { type: "system" }, "catalog.import", "product_import", importId, {
    created: counts.created,
    updated: counts.updated,
    errors: errors.length,
    priceChanges: counts.prices.slice(0, 200),
  });
  return finish({
    status: "completed",
    totalRows: plan.totalRows,
    createdCount: counts.created,
    updatedCount: counts.updated,
    errorCount: errors.length,
    errors: errors.slice(0, MAX_STORED_ERRORS),
  });
}

