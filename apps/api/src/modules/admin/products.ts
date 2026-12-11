/**
 * Product review (ADR-045): sellers submit, an admin approves (→ active) or rejects with a
 * reason (→ rejected). The same "reject" takes a live product down.
 */
import { sql } from "drizzle-orm";
import type { AdminProductDetail, AdminProductList, AdminProductRow, AdminProductTab } from "@repo/contracts";
import { db } from "@repo/db";
import { audit } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { storage } from "../../lib/services";
import { rows } from "../cart/queries";
import { notifyStore } from "../notifications/notify";
import { assertTransition } from "../orders/state";
import { adminActor, iso, like, money, paginate } from "./common";

type Row = {
  id: string; slug: string; title: string; status: AdminProductTab; storeId: string; storeName: string; storeSlug: string;
  imageKey: string | null; priceFrom: number | null; submittedAt: Date | null; updatedAt: Date; rejectReason: string | null;
};

const SELECT = sql`
  select p.id, p.slug, p.title, p.status, s.id as "storeId", s.name as "storeName", s.slug as "storeSlug",
    (select coalesce(m.thumb_key, m.storage_key) from product_images pi join media_assets m on m.id = pi.media_asset_id
      where pi.product_id = p.id and m.status <> 'failed' order by pi.position, pi.id limit 1) as "imageKey",
    (select min(price_amount) from product_variants v where v.product_id = p.id and v.is_active)::int as "priceFrom",
    p.submitted_at as "submittedAt", p.updated_at as "updatedAt", p.reject_reason as "rejectReason"`;

function toRow(r: Row): AdminProductRow {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    status: r.status,
    store: { id: r.storeId, name: r.storeName, slug: r.storeSlug },
    image: r.imageKey ? storage.publicUrl(r.imageKey) : null,
    priceFrom: r.priceFrom === null ? null : money(r.priceFrom),
    submittedAt: iso(r.submittedAt),
    updatedAt: iso(r.updatedAt)!,
    rejectReason: r.status === "rejected" ? r.rejectReason : null,
  };
}

export async function list(query: { status?: AdminProductTab; q?: string; page?: number }): Promise<AdminProductList> {
  const status = query.status ?? "pending_review";
  const term = like(query.q);
  const from = sql`from products p join stores s on s.id = p.store_id
    where p.deleted_at is null and p.status = ${status}
    ${term ? sql`and (p.title ilike ${term} or s.name ilike ${term} or p.slug ilike ${term})` : sql``}`;
  const pg = await paginate(from, query.page);
  // The review queue is oldest first; the other tabs show the latest change first
  const order = status === "pending_review" ? sql`p.submitted_at asc nulls last, p.id` : sql`p.updated_at desc, p.id`;
  const list = await rows<Row>(sql`${SELECT} ${from} order by ${order} limit ${pg.limit} offset ${pg.offset}`);
  const [c] = await rows<AdminProductList["counts"]>(sql`
    select count(*) filter (where status = 'pending_review')::int as pending_review,
      count(*) filter (where status = 'active')::int as active,
      count(*) filter (where status = 'rejected')::int as rejected
    from products where deleted_at is null`);
  return { items: list.map(toRow), page: pg.page, pageCount: pg.pageCount, total: pg.total, counts: c! };
}

export async function detail(id: string): Promise<AdminProductDetail> {
  const [r] = await rows<Row & { description: string; catTh: string; catEn: string; brand: string | null; reviewedAt: Date | null; reviewedBy: string | null; isFeatured: boolean }>(sql`
    ${SELECT}, p.description, c.name_th as "catTh", c.name_en as "catEn", b.name as brand,
      p.reviewed_at as "reviewedAt", u.name as "reviewedBy", p.is_featured as "isFeatured"
    from products p join stores s on s.id = p.store_id join categories c on c.id = p.category_id
      left join brands b on b.id = p.brand_id left join "user" u on u.id = p.reviewed_by
    where p.id = ${id} and p.deleted_at is null and p.status in ('pending_review', 'active', 'rejected')`);
  if (!r) throw new DomainError("not_found", 404);
  const images = await rows<{ key: string; alt: string | null }>(sql`
    select m.storage_key as key, pi.alt from product_images pi join media_assets m on m.id = pi.media_asset_id
    where pi.product_id = ${id} and m.status <> 'failed' order by pi.position, pi.id`);
  const variants = await rows<{ sku: string; options: Record<string, string>; price: number; compareAt: number | null; available: number; isActive: boolean }>(sql`
    select v.sku, v.options, v.price_amount as price, v.compare_at_amount as "compareAt", (coalesce(i.on_hand, 0) - coalesce(i.reserved, 0))::int as available, v.is_active as "isActive"
    from product_variants v left join inventory i on i.variant_id = v.id where v.product_id = ${id} order by v.created_at, v.id`);
  return {
    ...toRow(r),
    description: r.description,
    category: { nameTh: r.catTh, nameEn: r.catEn },
    brand: r.brand,
    images: images.map((i) => ({ url: storage.publicUrl(i.key), alt: i.alt ?? "" })),
    variants: variants.map((v) => ({ ...v, price: money(v.price), compareAt: v.compareAt === null ? null : money(v.compareAt) })),
    reviewedAt: iso(r.reviewedAt),
    reviewedBy: r.reviewedBy,
    isFeatured: r.isFeatured,
  };
}

async function decide(adminId: string, id: string, to: "active" | "rejected", reason?: string) {
  await db.transaction(async (tx) => {
    const [p] = await rows<{ status: "draft" | AdminProductTab | "archived"; storeId: string; title: string; slug: string }>(
      sql`select status, store_id as "storeId", title, slug from products where id = ${id} and deleted_at is null for update`,
      tx,
    );
    if (!p) throw new DomainError("not_found", 404);
    if (p.status === to) throw new DomainError("already_decided", 409);
    try {
      assertTransition("product", p.status, to);
    } catch {
      throw new DomainError("invalid_transition", 409);
    }
    if (to === "active") {
      // The store may have changed since it was submitted
      const [ok] = await rows<{ ok: boolean }>(sql`
        select (s.status = 'active'
          and exists (select 1 from product_variants v where v.product_id = ${id} and v.is_active)
          and exists (select 1 from product_images pi join media_assets m on m.id = pi.media_asset_id where pi.product_id = ${id} and m.status <> 'failed')) as ok
        from products p join stores s on s.id = p.store_id where p.id = ${id}`, tx);
      if (!ok?.ok) throw new DomainError("not_publishable", 409);
    }
    await tx.execute(sql`
      update products set status = ${to}, reject_reason = ${to === "rejected" ? reason! : null},
        reviewed_at = now(), reviewed_by = ${adminId}, updated_at = now()
      where id = ${id}`);
    const action = to === "active" ? "approve" : p.status === "active" ? "take_down" : "reject";
    await audit(tx, adminActor(adminId), `product.${action}`, "product", id, { from: p.status, to, ...(reason ? { reason } : {}) });
    await notifyStore(tx, p.storeId, to === "active" ? "product.approved" : "product.rejected", { title: p.title, ...(reason ? { reason } : {}) }, `/seller/products/${id}`);
  });
  return detail(id);
}

export const approve = (adminId: string, id: string) => decide(adminId, id, "active");
export const reject = (adminId: string, id: string, reason: string) => decide(adminId, id, "rejected", reason.trim());
