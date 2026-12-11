/**
 * Seller uploads: the browser PUTs straight to storage with a presigned URL, then tells
 * the API the key. The API checks the key is under the store's prefix and what was
 * really stored (size, type) before recording it; the worker makes the thumbnail.
 */
import { and, asc, eq, sql } from "drizzle-orm";
import {
  type AddImageBody,
  MAX_IMPORT_BYTES,
  MAX_PRODUCT_IMAGES,
  MAX_SELLER_IMAGE_BYTES,
  SELLER_CSV_TYPES,
  SELLER_IMAGE_TYPES,
  type SellerPresignBody,
} from "@repo/contracts";
import { db, schema } from "@repo/db";
import { buildObjectKey } from "@repo/storage";
import { audit } from "../../lib/audit";
import { DomainError, isUniqueViolation } from "../../lib/errors";
import { enqueueOutbox } from "../../lib/outbox";
import { storage } from "../../lib/services";
import { type Executor, rows } from "../cart/queries";
import { getProduct } from "./products";
import { getStore, type SellerContext } from "./store";

const PRESIGN_SECONDS = 300;

/** Where each kind of upload lives; CSV files are private (no public URL). */
export const prefixFor = (storeId: string, purpose: SellerPresignBody["purpose"]) =>
  purpose === "product_image" ? `public/stores/${storeId}/products` : purpose === "store_logo" ? `public/stores/${storeId}/logo` : `private/imports/${storeId}`;

const isImage = (t: string) => (SELLER_IMAGE_TYPES as readonly string[]).includes(t);
const isCsv = (t: string) => (SELLER_CSV_TYPES as readonly string[]).includes(t);

export function presign(ctx: SellerContext, body: SellerPresignBody) {
  const csv = body.purpose === "import_csv";
  if (csv ? !isCsv(body.contentType) : !isImage(body.contentType)) throw new DomainError("unsupported_type", 422);
  if (body.size > (csv ? MAX_IMPORT_BYTES : MAX_SELLER_IMAGE_BYTES)) throw new DomainError("too_large", 422);
  const key = buildObjectKey(prefixFor(ctx.storeId, body.purpose), body.filename);
  return { key, url: storage.presignUpload(key, body.contentType, PRESIGN_SECONDS), method: "PUT" as const, expiresIn: PRESIGN_SECONDS };
}

/** Checks an uploaded object: under the store's prefix, present, an allowed type and size. */
export async function checkUpload(ctx: SellerContext, key: string, purpose: SellerPresignBody["purpose"]) {
  if (!key.startsWith(`${prefixFor(ctx.storeId, purpose)}/`) || key.includes("..")) throw new DomainError("foreign_key", 403);
  let meta: { size: number; type: string };
  try {
    meta = await storage.stat(key);
  } catch {
    throw new DomainError("upload_missing", 422);
  }
  const type = meta.type.split(";")[0]!.trim();
  const csv = purpose === "import_csv";
  if (csv ? !isCsv(type) : !isImage(type)) throw new DomainError("unsupported_type", 422);
  if (meta.size <= 0 || meta.size > (csv ? MAX_IMPORT_BYTES : MAX_SELLER_IMAGE_BYTES)) throw new DomainError("too_large", 422);
  return { size: meta.size, type };
}

async function recordMedia(ctx: SellerContext, key: string, file: { size: number; type: string }, tx: Executor) {
  try {
    const [media] = await tx
      .insert(schema.mediaAssets)
      .values({ storageKey: key, contentType: file.type, sizeBytes: file.size, status: "pending", storeId: ctx.storeId, uploadedBy: ctx.userId })
      .returning({ id: schema.mediaAssets.id });
    await enqueueOutbox("media.process", { mediaAssetId: media!.id }, tx);
    return media!.id;
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("already_used", 409);
    throw err;
  }
}

async function lockProduct(ctx: SellerContext, productId: string, tx: Executor) {
  const [product] = await tx
    .select({ id: schema.products.id, status: schema.products.status })
    .from(schema.products)
    .where(and(eq(schema.products.id, productId), eq(schema.products.storeId, ctx.storeId)))
    .for("update");
  if (!product) throw new DomainError("not_found", 404);
  if (product.status === "archived") throw new DomainError("archived", 409);
  return product;
}

export async function addImage(ctx: SellerContext, productId: string, body: AddImageBody) {
  const file = await checkUpload(ctx, body.key, "product_image");
  return db.transaction(async (tx) => {
    await lockProduct(ctx, productId, tx);
    const [{ n, next }] = (await rows<{ n: number; next: number }>(
      sql`select count(*)::int as n, coalesce(max(position) + 1, 0)::int as next from product_images where product_id = ${productId}`,
      tx,
    )) as [{ n: number; next: number }];
    if (n >= MAX_PRODUCT_IMAGES) throw new DomainError("too_many_images", 409);
    const mediaId = await recordMedia(ctx, body.key, file, tx);
    await tx.insert(schema.productImages).values({ productId, mediaAssetId: mediaId, alt: body.alt?.trim() ?? "", position: next });
    await tx.update(schema.products).set({ updatedAt: new Date() }).where(eq(schema.products.id, productId));
    return getProduct(ctx, productId, tx);
  });
}

export async function deleteImage(ctx: SellerContext, productId: string, imageId: string) {
  return db.transaction(async (tx) => {
    const product = await lockProduct(ctx, productId, tx);
    const [image] = await tx
      .select({ id: schema.productImages.id, mediaId: schema.mediaAssets.id, key: schema.mediaAssets.storageKey, thumb: schema.mediaAssets.thumbKey })
      .from(schema.productImages)
      .innerJoin(schema.mediaAssets, eq(schema.mediaAssets.id, schema.productImages.mediaAssetId))
      .where(and(eq(schema.productImages.id, imageId), eq(schema.productImages.productId, productId)));
    if (!image) throw new DomainError("not_found", 404);
    if (product.status === "active") {
      const [{ n }] = (await rows<{ n: number }>(sql`select count(*)::int as n from product_images where product_id = ${productId}`, tx)) as [{ n: number }];
      if (n <= 1) throw new DomainError("last_image", 409);
    }
    await tx.delete(schema.productImages).where(eq(schema.productImages.id, imageId));
    // Order snapshots keep only the key string, so the file can go once nothing points at it
    const [{ used }] = (await rows<{ used: boolean }>(
      sql`select exists (select 1 from product_images where media_asset_id = ${image.mediaId})
             or exists (select 1 from stores where logo_media_id = ${image.mediaId}) as used`,
      tx,
    )) as [{ used: boolean }];
    if (!used) {
      await tx.delete(schema.mediaAssets).where(eq(schema.mediaAssets.id, image.mediaId));
      await enqueueOutbox("media.delete", { keys: [image.key, ...(image.thumb ? [image.thumb] : [])] }, tx);
    }
    await tx.update(schema.products).set({ updatedAt: new Date() }).where(eq(schema.products.id, productId));
    return getProduct(ctx, productId, tx);
  });
}

/** New order of all the product's images (the list must name each image once). */
export async function reorderImages(ctx: SellerContext, productId: string, imageIds: string[]) {
  return db.transaction(async (tx) => {
    await lockProduct(ctx, productId, tx);
    const current = await tx
      .select({ id: schema.productImages.id })
      .from(schema.productImages)
      .where(eq(schema.productImages.productId, productId))
      .orderBy(asc(schema.productImages.position));
    const same = current.length === imageIds.length && new Set(imageIds).size === imageIds.length && current.every((c) => imageIds.includes(c.id));
    if (!same) throw new DomainError("image_list_mismatch", 422);
    for (const [position, id] of imageIds.entries()) {
      await tx.update(schema.productImages).set({ position }).where(eq(schema.productImages.id, id));
    }
    await tx.update(schema.products).set({ updatedAt: new Date() }).where(eq(schema.products.id, productId));
    return getProduct(ctx, productId, tx);
  });
}

export async function setLogo(ctx: SellerContext, key: string) {
  const file = await checkUpload(ctx, key, "store_logo");
  await db.transaction(async (tx) => {
    const [old] = await tx
      .select({ id: schema.mediaAssets.id, key: schema.mediaAssets.storageKey, thumb: schema.mediaAssets.thumbKey })
      .from(schema.stores)
      .innerJoin(schema.mediaAssets, eq(schema.mediaAssets.id, schema.stores.logoMediaId))
      .where(eq(schema.stores.id, ctx.storeId))
      .for("update", { of: schema.stores });
    const mediaId = await recordMedia(ctx, key, file, tx);
    await tx.update(schema.stores).set({ logoMediaId: mediaId }).where(eq(schema.stores.id, ctx.storeId));
    if (old) {
      await tx.delete(schema.mediaAssets).where(eq(schema.mediaAssets.id, old.id));
      await enqueueOutbox("media.delete", { keys: [old.key, ...(old.thumb ? [old.thumb] : [])] }, tx);
    }
    await audit(tx, { type: "user", id: ctx.userId }, "store.logo", "store", ctx.storeId, { key });
  });
  return getStore(ctx);
}
