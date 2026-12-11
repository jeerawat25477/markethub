/**
 * The home page (Phase 7B): section order and visibility, featured products, popular
 * categories (set on the category) and hero banners. Banner images upload straight to
 * storage under `public/banners/` (presigned PUT), like seller images.
 */
import { sql } from "drizzle-orm";
import {
  type AdminBanner,
  type AdminBannerList,
  type AdminHome,
  type AdminPresignBody,
  type CreateBannerBody,
  HOME_SECTIONS,
  type HomeSectionsBody,
  MAX_SELLER_IMAGE_BYTES,
  SELLER_IMAGE_TYPES,
  type UpdateBannerBody,
} from "@repo/contracts";
import { db, schema, settings } from "@repo/db";
import { buildObjectKey } from "@repo/storage";
import { audit } from "../../lib/audit";
import { DomainError, isUniqueViolation } from "../../lib/errors";
import { enqueueOutbox } from "../../lib/outbox";
import { storage } from "../../lib/services";
import { type Executor, rows } from "../cart/queries";
import { adminActor, iso } from "./common";

const BANNER_PREFIX = "public/banners";
const PRESIGN_SECONDS = 300;

// ---- Sections, featured products, popular categories ----

export async function getHome(): Promise<AdminHome> {
  const [sections, featured, popularCategories] = await Promise.all([
    settings.homeSections(db),
    rows<{ id: string; title: string; slug: string; store: string; imageKey: string | null }>(sql`
      select p.id, p.title, p.slug, s.name as store,
        (select coalesce(m.thumb_key, m.storage_key) from product_images pi join media_assets m on m.id = pi.media_asset_id
          where pi.product_id = p.id and m.status <> 'failed' order by pi.position, pi.id limit 1) as "imageKey"
      from products p join stores s on s.id = p.store_id
      where p.is_featured and p.deleted_at is null order by p.created_at desc`),
    rows<AdminHome["popularCategories"][number]>(sql`
      select id, name_th as "nameTh", name_en as "nameEn", popular_position as "popularPosition"
      from categories where is_popular order by popular_position, sort_order, name_en`),
  ]);
  return {
    sections: sections.map((s) => ({ key: s.key, enabled: s.enabled })),
    featured: featured.map((f) => ({ id: f.id, title: f.title, slug: f.slug, store: f.store, image: f.imageKey ? storage.publicUrl(f.imageKey) : null })),
    popularCategories,
  };
}

export async function putSections(adminId: string, body: HomeSectionsBody) {
  const keys = body.items.map((s) => s.key);
  if (new Set(keys).size !== HOME_SECTIONS.length || !HOME_SECTIONS.every((k) => keys.includes(k))) throw new DomainError("bad_sections", 422);
  await db.transaction(async (tx) => {
    await tx.execute(sql`delete from home_sections`);
    await tx.insert(schema.homeSections).values(body.items.map((s, position) => ({ key: s.key, isEnabled: s.enabled, position })));
    await audit(tx, adminActor(adminId), "home.sections", "home", "sections", { items: body.items });
  });
  return getHome();
}

/** Featured products show in the home page's "recommended" rail (only while on sale). */
export async function setFeatured(adminId: string, productId: string, featured: boolean) {
  await db.transaction(async (tx) => {
    const [p] = await rows<{ status: string; isFeatured: boolean }>(
      sql`select status, is_featured as "isFeatured" from products where id = ${productId} and deleted_at is null for update`,
      tx,
    );
    if (!p) throw new DomainError("not_found", 404);
    if (featured && p.status !== "active") throw new DomainError("not_active", 409);
    if (p.isFeatured === featured) return;
    await tx.execute(sql`update products set is_featured = ${featured} where id = ${productId}`);
    await audit(tx, adminActor(adminId), featured ? "product.feature" : "product.unfeature", "product", productId);
  });
}

// ---- Banners ----

const isImage = (t: string) => (SELLER_IMAGE_TYPES as readonly string[]).includes(t);

export function presign(body: AdminPresignBody) {
  if (!isImage(body.contentType)) throw new DomainError("unsupported_type", 422);
  if (body.size > MAX_SELLER_IMAGE_BYTES) throw new DomainError("too_large", 422);
  const key = buildObjectKey(BANNER_PREFIX, body.filename);
  return { key, url: storage.presignUpload(key, body.contentType, PRESIGN_SECONDS), method: "PUT" as const, expiresIn: PRESIGN_SECONDS };
}

/** Checks the uploaded image and records it (the worker makes the thumbnail); returns the media id. */
async function recordImage(adminId: string, key: string, tx: Executor) {
  if (!key.startsWith(`${BANNER_PREFIX}/`) || key.includes("..")) throw new DomainError("foreign_key", 403);
  let meta: { size: number; type: string };
  try {
    meta = await storage.stat(key);
  } catch {
    throw new DomainError("upload_missing", 422);
  }
  const type = meta.type.split(";")[0]!.trim();
  if (!isImage(type)) throw new DomainError("unsupported_type", 422);
  if (meta.size <= 0 || meta.size > MAX_SELLER_IMAGE_BYTES) throw new DomainError("too_large", 422);
  try {
    const [media] = await tx
      .insert(schema.mediaAssets)
      .values({ storageKey: key, contentType: type, sizeBytes: meta.size, status: "pending", uploadedBy: adminId })
      .returning({ id: schema.mediaAssets.id });
    await enqueueOutbox("media.process", { mediaAssetId: media!.id }, tx);
    return media!.id;
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("already_used", 409);
    throw err;
  }
}

type BannerRow = Omit<AdminBanner, "image" | "startsAt" | "endsAt"> & { storageKey: string; startsAt: Date; endsAt: Date | null };

const BANNER = sql`
  select b.id, m.storage_key as "storageKey", b.title_th as "titleTh", b.title_en as "titleEn", b.subtitle_th as "subtitleTh",
    b.subtitle_en as "subtitleEn", b.href, b.sort_order as "sortOrder", b.starts_at as "startsAt", b.ends_at as "endsAt",
    b.is_active as "isActive", (b.is_active and b.starts_at <= now() and (b.ends_at is null or b.ends_at > now())) as live
  from banners b join media_assets m on m.id = b.media_asset_id`;

const toBanner = (b: BannerRow): AdminBanner => ({
  id: b.id,
  image: storage.publicUrl(b.storageKey),
  titleTh: b.titleTh,
  titleEn: b.titleEn,
  subtitleTh: b.subtitleTh,
  subtitleEn: b.subtitleEn,
  href: b.href,
  sortOrder: b.sortOrder,
  startsAt: iso(b.startsAt)!,
  endsAt: iso(b.endsAt),
  isActive: b.isActive,
  live: b.live,
});

export async function listBanners(): Promise<AdminBannerList> {
  return { items: (await rows<BannerRow>(sql`${BANNER} order by b.sort_order, b.created_at`)).map(toBanner) };
}

async function banner(id: string, ex: Executor) {
  const [b] = await rows<BannerRow>(sql`${BANNER} where b.id = ${id}`, ex);
  if (!b) throw new DomainError("not_found", 404);
  return toBanner(b);
}

const checkWindow = (startsAt: string | Date, endsAt: string | Date | null | undefined) => {
  if (endsAt && new Date(endsAt) <= new Date(startsAt)) throw new DomainError("bad_window", 422);
};
const opt = (s: string | null | undefined) => (s?.trim() ? s.trim() : null);

export function createBanner(adminId: string, body: CreateBannerBody) {
  const startsAt = body.startsAt ?? new Date().toISOString();
  checkWindow(startsAt, body.endsAt);
  return db.transaction(async (tx) => {
    const mediaId = await recordImage(adminId, body.key, tx);
    const [b] = await rows<{ id: string }>(sql`
      insert into banners (media_asset_id, title_th, title_en, subtitle_th, subtitle_en, href, sort_order, starts_at, ends_at, is_active)
      values (${mediaId}, ${body.titleTh.trim()}, ${body.titleEn.trim()}, ${opt(body.subtitleTh)}, ${opt(body.subtitleEn)}, ${body.href},
        ${body.sortOrder ?? 0}, ${startsAt}, ${body.endsAt ?? null}, ${body.isActive ?? true})
      returning id`, tx);
    await audit(tx, adminActor(adminId), "banner.create", "banner", b!.id, { title: body.titleTh });
    return banner(b!.id, tx);
  });
}

export function updateBanner(adminId: string, id: string, body: UpdateBannerBody) {
  return db.transaction(async (tx) => {
    const before = await banner(id, tx);
    const startsAt = body.startsAt ?? before.startsAt;
    const endsAt = body.endsAt === undefined ? before.endsAt : body.endsAt;
    checkWindow(startsAt, endsAt);
    const mediaId = body.key ? await recordImage(adminId, body.key, tx) : null;
    await tx.execute(sql`
      update banners set
        media_asset_id = coalesce(${mediaId}::uuid, media_asset_id),
        title_th = ${body.titleTh?.trim() ?? before.titleTh}, title_en = ${body.titleEn?.trim() ?? before.titleEn},
        subtitle_th = ${body.subtitleTh === undefined ? before.subtitleTh : opt(body.subtitleTh)},
        subtitle_en = ${body.subtitleEn === undefined ? before.subtitleEn : opt(body.subtitleEn)},
        href = ${body.href ?? before.href}, sort_order = ${body.sortOrder ?? before.sortOrder},
        starts_at = ${startsAt}, ends_at = ${endsAt}, is_active = ${body.isActive ?? before.isActive}, updated_at = now()
      where id = ${id}`);
    const { key: _key, ...changes } = body;
    await audit(tx, adminActor(adminId), "banner.update", "banner", id, { changes, newImage: Boolean(mediaId) });
    return banner(id, tx);
  });
}

export function deleteBanner(adminId: string, id: string) {
  return db.transaction(async (tx) => {
    const b = await banner(id, tx);
    await tx.execute(sql`delete from banners where id = ${id}`);
    await audit(tx, adminActor(adminId), "banner.delete", "banner", id, { title: b.titleTh });
  });
}
