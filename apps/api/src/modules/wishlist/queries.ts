import { db, schema } from "@repo/db";
import { eq, sql } from "drizzle-orm";
import { effectivePrice, lineState } from "../pricing";
import { addItem, CartError, ensureCart, rows, VARIANT_JOINS, VARIANT_NOW, type Executor } from "../cart/queries";

/** The signed-in user's wishlist. Every query is scoped to the session's user id. */

async function ensureWishlist(userId: string, ex: Executor = db) {
  const [row] = await ex
    .insert(schema.wishlists)
    .values({ userId })
    .onConflictDoUpdate({ target: schema.wishlists.userId, set: { updatedAt: sql`now()` } })
    .returning({ id: schema.wishlists.id });
  return row!.id;
}

const itemsOf = (userId: string) =>
  sql`wishlist_items wi join wishlists w on w.id = wi.wishlist_id and w.user_id = ${userId}`;

export async function variantIds(userId: string): Promise<string[]> {
  const found = await rows<{ variantId: string }>(sql`select wi.variant_id as "variantId" from ${itemsOf(userId)} order by wi.created_at desc`);
  return found.map((r) => r.variantId);
}

type ItemRow = Parameters<typeof effectivePrice>[0] & {
  variantId: string;
  productSlug: string;
  title: string;
  storeSlug: string;
  storeName: string;
  imageKey: string | null;
  imageAlt: string | null;
  options: { th: string; en: string; value: string }[] | null;
  available: number;
  isActive: boolean;
  addedAt: Date;
};

export async function listItems(userId: string, urlFor: (key: string) => string) {
  const found = await rows<ItemRow>(sql`
    select wi.variant_id as "variantId", wi.created_at as "addedAt", p.slug as "productSlug", p.title,
      s.slug as "storeSlug", s.name as "storeName", img.storage_key as "imageKey", img.alt as "imageAlt", opts.options,
      ${VARIANT_NOW}
    from ${itemsOf(userId)}
    join product_variants pv on pv.id = wi.variant_id
    ${VARIANT_JOINS}
    left join lateral (
      select coalesce(m.thumb_key, m.storage_key) as storage_key, pi.alt from product_images pi join media_assets m on m.id = pi.media_asset_id and m.status <> 'failed'
      where pi.product_id = p.id order by (pi.variant_id = pv.id) desc nulls last, pi.position limit 1
    ) img on true
    left join lateral (
      select json_agg(json_build_object('th', a.name_th, 'en', a.name_en, 'value', pv.options->>a.code) order by a.sort_order) as options
      from attributes a where pv.options ? a.code
    ) opts on true
    order by wi.created_at desc`);
  return found.map((r) => {
    const { price, compareAt } = effectivePrice(r);
    return {
      variantId: r.variantId,
      productSlug: r.productSlug,
      title: r.title,
      image: r.imageKey ? { url: urlFor(r.imageKey), alt: r.imageAlt ?? r.title } : null,
      options: (r.options ?? []).map((o) => ({ name: { th: o.th, en: o.en }, value: o.value })),
      store: { slug: r.storeSlug, name: r.storeName },
      price,
      compareAt,
      availability: lineState({ quantity: 1, available: r.available, isActive: r.isActive }).availability,
      addedAt: new Date(r.addedAt).toISOString(),
    };
  });
}

/** Idempotent: adding twice keeps one row. */
export async function addVariant(userId: string, variantId: string) {
  const [variant] = await db.select({ id: schema.productVariants.id }).from(schema.productVariants).where(eq(schema.productVariants.id, variantId));
  if (!variant) throw new CartError("not_found", 404);
  const wishlistId = await ensureWishlist(userId);
  await db.insert(schema.wishlistItems).values({ wishlistId, variantId }).onConflictDoNothing();
}

/** Idempotent: removing what is not there is fine. */
export async function removeVariant(userId: string, variantId: string, ex: Executor = db) {
  await ex.execute(sql`delete from wishlist_items wi using wishlists w where w.id = wi.wishlist_id and w.user_id = ${userId} and wi.variant_id = ${variantId}`);
}

/** One unit into the cart, out of the wishlist; both or neither. */
export async function moveToCart(userId: string, variantId: string) {
  return db.transaction(async (tx) => {
    const [held] = await rows<{ id: string }>(sql`select wi.id from ${itemsOf(userId)} where wi.variant_id = ${variantId}`, tx);
    if (!held) throw new CartError("not_found", 404);
    const cartId = await ensureCart({ userId }, tx);
    const added = await addItem(cartId, variantId, 1, tx);
    await removeVariant(userId, variantId, tx);
    return added;
  });
}

