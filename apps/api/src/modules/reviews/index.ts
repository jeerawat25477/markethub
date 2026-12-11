/**
 * Reviews by real buyers (ADR-044): one per order item the buyer received, editable; the
 * store may reply once. products.rating_avg (× 100) and rating_count are recomputed from
 * the visible reviews in the same transaction, so they never drift.
 */
import { db } from "@repo/db";
import { sql } from "drizzle-orm";
import type { CreateReviewBody, ReviewDto, ReviewList, ReviewableList, SellerReviewList, UpdateReviewBody } from "@repo/contracts";
import { audit } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { rows, type Executor, type Tx } from "../cart/queries";

const PAGE = 10;
const SELLER_PAGE = 20;
const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);

type Row = {
  id: string;
  rating: number;
  body: string;
  userName: string;
  options: { name: string; nameEn?: string; value: string }[];
  createdAt: Date;
  updatedAt: Date;
  sellerReply: string | null;
  repliedAt: Date | null;
};

/** "สมชาย ใจดี" → "สมชาย ใ." : first name and an initial, nothing more about the buyer. */
export function authorName(name: string) {
  const [first = "", second] = name.trim().split(/\s+/);
  return second ? `${first} ${[...second][0]}.` : first || "—";
}

const SELECT = sql`
  select r.id, r.rating, r.body, u.name as "userName", oi.options, r.created_at as "createdAt", r.updated_at as "updatedAt",
    r.seller_reply as "sellerReply", r.replied_at as "repliedAt"
  from reviews r join "user" u on u.id = r.user_id join order_items oi on oi.id = r.order_item_id`;

const toDto = (r: Row): ReviewDto => ({
  id: r.id,
  rating: r.rating,
  body: r.body,
  author: authorName(r.userName),
  options: r.options.map((o) => ({ name: { th: o.name, en: o.nameEn ?? o.name }, value: o.value })),
  createdAt: iso(r.createdAt)!,
  // Insert sets both stamps from one now(); only an edit moves updated_at (a reply does not)
  edited: new Date(r.updatedAt).getTime() > new Date(r.createdAt).getTime(),
  sellerReply: r.sellerReply,
  repliedAt: iso(r.repliedAt),
});

export async function listForProduct(slug: string, page: number, rating?: number): Promise<ReviewList | null> {
  const [p] = await rows<{ id: string }>(sql`select id from products where slug = ${slug} and status = 'active'`);
  if (!p) return null;
  const visible = sql`r.product_id = ${p.id} and r.status = 'visible'`;
  const where = rating ? sql`${visible} and r.rating = ${rating}` : visible;
  const [h] = await rows<{ s5: number; s4: number; s3: number; s2: number; s1: number; filtered: number }>(sql`
    select ${sql.join([5, 4, 3, 2, 1].map((n) => sql`count(*) filter (where r.rating = ${n})::int as ${sql.raw(`s${n}`)}`), sql`, `)},
      count(*) filter (where ${rating ? sql`r.rating = ${rating}` : sql`true`})::int as filtered
    from reviews r where ${visible}`);
  const histogram = [h!.s5, h!.s4, h!.s3, h!.s2, h!.s1];
  const count = histogram.reduce((a, n) => a + n, 0);
  const sum = histogram.reduce((a, n, i) => a + n * (5 - i), 0);
  const list = await rows<Row>(sql`${SELECT} where ${where} order by r.created_at desc, r.id limit ${PAGE} offset ${(page - 1) * PAGE}`);
  return {
    items: list.map(toDto),
    page,
    pageCount: Math.max(1, Math.ceil(h!.filtered / PAGE)),
    summary: { average: count ? Math.round((sum / count) * 100) / 100 : 0, count, histogram },
  };
}

/** Lines the buyer received, newest first, with their review if written. */
export async function reviewable(userId: string, urlFor: (key: string) => string): Promise<ReviewableList> {
  const list = await rows<{
    orderItemId: string;
    orderId: string;
    productSlug: string;
    title: string;
    options: Row["options"];
    imageKey: string | null;
    deliveredAt: Date;
    reviewId: string | null;
    rating: number | null;
    body: string | null;
    sellerReply: string | null;
  }>(sql`
    select oi.id as "orderItemId", o.id as "orderId", oi.product_slug as "productSlug", oi.product_title as title, oi.options,
      oi.image_key as "imageKey", so.delivered_at as "deliveredAt", r.id as "reviewId", r.rating, r.body, r.seller_reply as "sellerReply"
    from order_items oi join seller_orders so on so.id = oi.seller_order_id join orders o on o.id = so.order_id
    left join reviews r on r.order_item_id = oi.id
    where o.user_id = ${userId} and so.fulfillment_status = 'delivered'
    order by so.delivered_at desc, oi.created_at limit 200`);
  return {
    items: list.map((i) => ({
      orderItemId: i.orderItemId,
      orderId: i.orderId,
      productSlug: i.productSlug,
      title: i.title,
      options: i.options.map((o) => ({ name: { th: o.name, en: o.nameEn ?? o.name }, value: o.value })),
      image: i.imageKey ? { url: urlFor(i.imageKey), alt: i.title } : null,
      deliveredAt: iso(i.deliveredAt)!,
      review: i.reviewId ? { id: i.reviewId, rating: i.rating!, body: i.body!, sellerReply: i.sellerReply } : null,
    })),
  };
}

export async function recompute(ex: Executor, productId: string) {
  await ex.execute(sql`
    update products p set
      rating_count = s.n,
      rating_avg = case when s.n = 0 then 0 else round(s.total * 100.0 / s.n)::int end,
      updated_at = now()
    from (select count(*)::int as n, coalesce(sum(rating), 0)::int as total from reviews where product_id = ${productId} and status = 'visible') s
    where p.id = ${productId}`);
}

export async function createReview(tx: Tx, userId: string, body: CreateReviewBody): Promise<string> {
  const [line] = await rows<{ productId: string | null; status: string }>(
    sql`select coalesce(v.product_id, (select id from products where slug = oi.product_slug)) as "productId", so.fulfillment_status as status
        from order_items oi join seller_orders so on so.id = oi.seller_order_id join orders o on o.id = so.order_id
        left join product_variants v on v.id = oi.variant_id
        where oi.id = ${body.orderItemId} and o.user_id = ${userId}`,
    tx,
  );
  if (!line || !line.productId) throw new DomainError("not_found", 404);
  if (line.status !== "delivered") throw new DomainError("not_delivered", 409);
  const [r] = await rows<{ id: string }>(
    sql`insert into reviews (product_id, order_item_id, user_id, rating, body)
        values (${line.productId}, ${body.orderItemId}, ${userId}, ${body.rating}, ${body.body.trim()})
        on conflict (order_item_id) do nothing returning id`,
    tx,
  );
  if (!r) throw new DomainError("already_reviewed", 409);
  await recompute(tx, line.productId);
  await audit(tx, { type: "user", id: userId }, "review.create", "review", r.id, { rating: body.rating });
  return r.id;
}

export async function updateReview(tx: Tx, userId: string, id: string, body: UpdateReviewBody) {
  const [r] = await rows<{ productId: string }>(
    sql`update reviews set rating = ${body.rating}, body = ${body.body.trim()}, updated_at = now()
        where id = ${id} and user_id = ${userId} returning product_id as "productId"`,
    tx,
  );
  if (!r) throw new DomainError("not_found", 404);
  await recompute(tx, r.productId);
  await audit(tx, { type: "user", id: userId }, "review.update", "review", id, { rating: body.rating });
}

export async function listForStore(storeId: string, page: number, unanswered: boolean): Promise<SellerReviewList> {
  const mine = sql`p.store_id = ${storeId} and r.status = 'visible'`;
  const where = unanswered ? sql`${mine} and r.seller_reply is null` : mine;
  const [c] = await rows<{ total: number; unanswered: number }>(sql`
    select count(*) filter (where ${unanswered ? sql`r.seller_reply is null` : sql`true`})::int as total,
      count(*) filter (where r.seller_reply is null)::int as unanswered
    from reviews r join products p on p.id = r.product_id where ${mine}`);
  const list = await rows<Row & { productTitle: string; productSlug: string }>(sql`
    select r.id, r.rating, r.body, u.name as "userName", oi.options, r.created_at as "createdAt", r.updated_at as "updatedAt",
      r.seller_reply as "sellerReply", r.replied_at as "repliedAt", p.title as "productTitle", p.slug as "productSlug"
    from reviews r join "user" u on u.id = r.user_id join order_items oi on oi.id = r.order_item_id join products p on p.id = r.product_id
    where ${where} order by r.created_at desc, r.id limit ${SELLER_PAGE} offset ${(page - 1) * SELLER_PAGE}`);
  return {
    items: list.map((r) => ({ ...toDto(r), productTitle: r.productTitle, productSlug: r.productSlug })),
    page,
    pageCount: Math.max(1, Math.ceil(c!.total / SELLER_PAGE)),
    unanswered: c!.unanswered,
  };
}

export async function reply(storeId: string, userId: string, id: string, text: string) {
  await db.transaction(async (tx) => {
    const [r] = await rows<{ replied: boolean }>(
      sql`select (r.seller_reply is not null) as replied from reviews r join products p on p.id = r.product_id
          where r.id = ${id} and p.store_id = ${storeId} for update of r`,
      tx,
    );
    if (!r) throw new DomainError("not_found", 404);
    if (r.replied) throw new DomainError("already_replied", 409);
    await tx.execute(sql`update reviews set seller_reply = ${text.trim()}, replied_at = now() where id = ${id}`);
    await audit(tx, { type: "user", id: userId }, "review.reply", "review", id);
  });
}
