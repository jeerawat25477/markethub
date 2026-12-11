import { db, schema } from "@repo/db";
import { type SQL, and, eq, sql } from "drizzle-orm";
import { cartSummary, couponDiscount, effectivePrice, lineState, MAX_LINE_QUANTITY } from "../pricing";
import { couponDto, type ResolvedCoupon, ruleOf } from "../coupons/resolve";
import { GUEST_CART_DAYS } from "./token";

/**
 * Cart reads and writes. Prices and stock are always read fresh from the catalog;
 * the cart stores only variant, quantity and the unit price the shopper last saw.
 */

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Executor = typeof db | Tx;
export const rows = async <T>(query: SQL, ex: Executor = db) => (await ex.execute(query)) as unknown as T[];

export class CartError extends Error {
  constructor(
    readonly code: "not_found" | "out_of_stock" | "unavailable",
    readonly status: 404 | 409,
  ) {
    super(code);
  }
}

export type CartOwner = { userId: string } | { guestHash: string };

const ownerWhere = (owner: CartOwner) =>
  "userId" in owner ? eq(schema.carts.userId, owner.userId) : eq(schema.carts.guestTokenHash, owner.guestHash);

export async function findCartId(owner: CartOwner, ex: Executor = db): Promise<string | null> {
  const [row] = await ex
    .select({ id: schema.carts.id, expiresAt: schema.carts.expiresAt })
    .from(schema.carts)
    .where(ownerWhere(owner));
  if (!row) return null;
  if (row.expiresAt && row.expiresAt < new Date()) return null; // expired guest cart; the worker removes it
  return row.id;
}

/** The owner's cart, created on first use. Guest carts get (and refresh) a 30-day expiry. */
export async function ensureCart(owner: CartOwner, ex: Executor = db): Promise<string> {
  const values =
    "userId" in owner
      ? { userId: owner.userId }
      : { guestTokenHash: owner.guestHash, expiresAt: sql`now() + make_interval(days => ${GUEST_CART_DAYS})` };
  const target = "userId" in owner ? schema.carts.userId : schema.carts.guestTokenHash;
  const [row] = await ex
    .insert(schema.carts)
    .values(values as typeof schema.carts.$inferInsert)
    .onConflictDoUpdate({ target, set: "userId" in owner ? { updatedAt: sql`now()` } : { expiresAt: values.expiresAt as SQL, updatedAt: sql`now()` } })
    .returning({ id: schema.carts.id });
  return row!.id;
}

/** Price, stock and visibility of one variant, as the shop sells it right now. */
export const VARIANT_NOW = sql`
  pv.price_amount as "priceAmount", pv.compare_at_amount as "compareAtAmount", pv.currency,
  fd.deal_amount as "dealAmount", fd.ends_at as "dealEndsAt",
  coalesce(inv.on_hand - inv.reserved, 0)::int as available,
  (pv.is_active and p.status = 'active' and p.deleted_at is null and s.status = 'active') as "isActive"`;
export const VARIANT_JOINS = sql`
  join products p on p.id = pv.product_id
  join stores s on s.id = p.store_id
  left join inventory inv on inv.variant_id = pv.id
  left join lateral (
    select f.deal_amount, f.ends_at from flash_deals f
    where f.variant_id = pv.id and f.starts_at <= now() and f.ends_at > now()
    order by f.deal_amount limit 1
  ) fd on true`;

type VariantNow = {
  priceAmount: number;
  compareAtAmount: number | null;
  currency: string;
  dealAmount: number | null;
  dealEndsAt: Date | null;
  available: number;
  isActive: boolean;
};

async function variantNow(variantId: string, ex: Executor = db): Promise<VariantNow | null> {
  const [row] = await rows<VariantNow>(sql`select ${VARIANT_NOW} from product_variants pv ${VARIANT_JOINS} where pv.id = ${variantId}`, ex);
  return row ?? null;
}

/** Max units of this variant a line may hold now; throws when it cannot be sold. */
function sellable(v: VariantNow | null) {
  if (!v) throw new CartError("not_found", 404);
  const state = lineState({ quantity: 1, available: v.available, isActive: v.isActive });
  if (state.availability === "unavailable") throw new CartError("unavailable", 409);
  if (state.availability === "out_of_stock") throw new CartError("out_of_stock", 409);
  return { max: state.maxQuantity, price: effectivePrice(v).price.amount };
}

export type LineRow = VariantNow & {
  variantId: string;
  quantity: number;
  /** Null for a Buy Now line (the shopper is looking at today's price). */
  priceSeenAmount: number | null;
  storeId: string;
  sku: string;
  productSlug: string;
  title: string;
  storeSlug: string;
  storeName: string;
  imageKey: string | null;
  imageAlt: string | null;
  options: { th: string; en: string; value: string }[] | null;
};

/** The lines of a cart. */
export const loadLines = (cartId: string, ex: Executor = db) =>
  loadLinesFrom(sql`select variant_id, quantity, price_seen_amount, created_at from cart_items where cart_id = ${cartId}`, ex);

/** One variant bought on its own (Buy Now), priced like a cart line. */
export const loadSingleLine = (variantId: string, quantity: number, ex: Executor = db) =>
  loadLinesFrom(sql`select ${variantId}::uuid as variant_id, ${quantity}::int as quantity, null::int as price_seen_amount, now() as created_at`, ex);

/** `source` yields (variant_id, quantity, price_seen_amount, created_at) rows. */
async function loadLinesFrom(source: SQL, ex: Executor): Promise<LineRow[]> {
  return rows<LineRow>(
    sql`
    select ci.variant_id as "variantId", ci.quantity, ci.price_seen_amount as "priceSeenAmount",
      pv.sku, p.slug as "productSlug", p.title, s.id as "storeId", s.slug as "storeSlug", s.name as "storeName",
      img.storage_key as "imageKey", img.alt as "imageAlt", opts.options,
      ${VARIANT_NOW}
    from (${source}) ci
    join product_variants pv on pv.id = ci.variant_id
    ${VARIANT_JOINS}
    left join lateral (
      select coalesce(m.thumb_key, m.storage_key) as storage_key, pi.alt from product_images pi join media_assets m on m.id = pi.media_asset_id and m.status <> 'failed'
      where pi.product_id = p.id order by (pi.variant_id = pv.id) desc nulls last, pi.position limit 1
    ) img on true
    left join lateral (
      select json_agg(json_build_object('th', a.name_th, 'en', a.name_en, 'value', pv.options->>a.code) order by a.sort_order) as options
      from attributes a where pv.options ? a.code
    ) opts on true
    order by s.name, ci.created_at`,
    ex,
  );
}

/**
 * One line priced now: the DTO plus what counts toward totals. `priceChanged` is true
 * when the shopper last saw another price; `ok` when it can be bought exactly as is.
 */
export function priceLine(r: LineRow, urlFor: (key: string) => string) {
  const { price, compareAt } = effectivePrice(r);
  const state = lineState(r);
  const priceChanged = r.priceSeenAmount !== null && r.priceSeenAmount !== price.amount;
  return {
    purchasable: state.purchasable,
    unitAmount: price.amount,
    regularAmount: r.priceAmount,
    priceChanged,
    stockOk: state.availability === "ok",
    dto: {
      variantId: r.variantId,
      productSlug: r.productSlug,
      title: r.title,
      sku: r.sku,
      image: r.imageKey ? { url: urlFor(r.imageKey), alt: r.imageAlt ?? r.title } : null,
      options: (r.options ?? []).map((o) => ({ name: { th: o.th, en: o.en }, value: o.value })),
      quantity: r.quantity,
      unitPrice: price,
      compareAt,
      previousPrice: priceChanged ? { amount: r.priceSeenAmount!, currency: "THB" as const } : null,
      lineTotal: { amount: price.amount * state.purchasable, currency: "THB" as const },
      availability: state.availability,
      available: Math.max(0, r.available),
      maxQuantity: state.maxQuantity,
    },
  };
}

/**
 * Lines priced now, grouped by store, with totals. `urlFor` turns a storage key into a
 * URL; `coupons` are the stores' chosen coupons (resolved without a buyer, so per-buyer
 * limits wait for checkout). A coupon counts against the store's buyable items.
 */
export function toCart(lines: LineRow[], urlFor: (key: string) => string, coupons: Map<string, ResolvedCoupon> = new Map()) {
  type Group = { storeId: string; store: { slug: string; name: string }; lines: ReturnType<typeof priceLine>["dto"][]; items: number };
  const groups = new Map<string, Group>();
  const priced = lines.map((r) => priceLine(r, urlFor));
  lines.forEach((r, i) => {
    const group = groups.get(r.storeId) ?? { storeId: r.storeId, store: { slug: r.storeSlug, name: r.storeName }, lines: [], items: 0 };
    group.lines.push(priced[i]!.dto);
    group.items += priced[i]!.unitAmount * priced[i]!.purchasable;
    groups.set(r.storeId, group);
  });
  let couponTotal = 0;
  const out = [...groups.values()].map(({ items, ...g }) => {
    const chosen = coupons.get(g.storeId);
    const rule = ruleOf(chosen);
    const result = rule ? couponDiscount(rule, items) : { amount: 0 };
    const amount = "amount" in result ? result.amount : 0;
    couponTotal += amount;
    return { ...g, coupon: couponDto(chosen, { coupon: amount, couponIssue: "reason" in result ? result : null }) };
  });
  const hasIssues = priced.some((l) => l.priceChanged || !l.stockOk);
  const summary = cartSummary(priced);
  return {
    groups: out,
    summary: { ...summary, coupon: { amount: couponTotal, currency: "THB" as const }, total: { amount: summary.total.amount - couponTotal, currency: "THB" as const } },
    hasIssues,
  };
}

/** Coupon code per store id saved on the cart. */
export async function cartCoupons(cartId: string, ex: Executor = db): Promise<Record<string, string>> {
  const [row] = await rows<{ coupons: Record<string, string> }>(sql`select coupons from carts where id = ${cartId}`, ex);
  return row?.coupons ?? {};
}

/** Saves (or with null removes) a store's coupon code on the cart. */
export async function setCartCoupon(cartId: string, storeId: string, code: string | null) {
  await db.execute(
    code === null
      ? sql`update carts set coupons = coupons - ${storeId}::text, updated_at = now() where id = ${cartId}`
      : sql`update carts set coupons = coupons || jsonb_build_object(${storeId}::text, ${code}::text), updated_at = now() where id = ${cartId}`,
  );
}

export async function countItems(cartId: string | null): Promise<number> {
  if (!cartId) return 0;
  const [row] = await rows<{ count: number }>(sql`select coalesce(sum(quantity), 0)::int as count from cart_items where cart_id = ${cartId}`);
  return row!.count;
}

/**
 * Adds units of a variant. One row per variant (unique cart_id, variant_id), so
 * concurrent adds raise the quantity instead of duplicating; never above the cap or stock.
 */
export async function addItem(cartId: string, variantId: string, quantity: number, ex: Executor = db) {
  const { max, price } = sellable(await variantNow(variantId, ex));
  const [row] = await rows<{ quantity: number; before: number | null }>(
    sql`
    with before as (select quantity from cart_items where cart_id = ${cartId} and variant_id = ${variantId})
    insert into cart_items (cart_id, variant_id, quantity, price_seen_amount)
    values (${cartId}, ${variantId}, least(${quantity}::int, ${max}::int), ${price})
    on conflict (cart_id, variant_id) do update
      set quantity = greatest(1, least(cart_items.quantity + ${quantity}::int, ${max}::int)),
          price_seen_amount = excluded.price_seen_amount, updated_at = now()
    returning quantity, (select quantity from before) as before`,
    ex,
  );
  const added = Math.max(0, row!.quantity - (row!.before ?? 0));
  return { quantity: row!.quantity, added, capped: added < quantity };
}

export async function setQuantity(cartId: string, variantId: string, quantity: number) {
  const { max } = sellable(await variantNow(variantId));
  const updated = await db
    .update(schema.cartItems)
    .set({ quantity: Math.min(quantity, max) })
    .where(and(eq(schema.cartItems.cartId, cartId), eq(schema.cartItems.variantId, variantId)))
    .returning({ id: schema.cartItems.id });
  if (!updated.length) throw new CartError("not_found", 404);
}

export async function removeItem(cartId: string, variantId: string) {
  const removed = await db
    .delete(schema.cartItems)
    .where(and(eq(schema.cartItems.cartId, cartId), eq(schema.cartItems.variantId, variantId)))
    .returning({ id: schema.cartItems.id });
  if (!removed.length) throw new CartError("not_found", 404);
}

/** The shopper has seen the current prices: changed-price notices go away. */
export async function acknowledgePrices(cartId: string) {
  await db.transaction(async (tx) => {
    for (const line of await loadLines(cartId, tx)) {
      const now = effectivePrice(line).price.amount;
      if (now !== line.priceSeenAmount) {
        await tx
          .update(schema.cartItems)
          .set({ priceSeenAmount: now })
          .where(and(eq(schema.cartItems.cartId, cartId), eq(schema.cartItems.variantId, line.variantId)));
      }
    }
  });
}

/**
 * Moves a guest cart into the member's cart when they sign in. Lines for the same
 * variant are added together (up to the line cap; stock is checked when the cart is
 * read), so nothing is duplicated. The guest cart is then deleted.
 */
export async function mergeGuestCart(userId: string, guestHash: string): Promise<number> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"cart:" + userId}))`);
    const guestId = await findCartId({ guestHash }, tx);
    if (!guestId) {
      await tx.delete(schema.carts).where(eq(schema.carts.guestTokenHash, guestHash)); // expired leftovers
      return 0;
    }
    const memberId = await ensureCart({ userId }, tx);
    const merged = await rows<{ id: string }>(
      sql`
      insert into cart_items (cart_id, variant_id, quantity, price_seen_amount, currency)
      select ${memberId}, g.variant_id, g.quantity, g.price_seen_amount, g.currency from cart_items g where g.cart_id = ${guestId}
      on conflict (cart_id, variant_id) do update
        set quantity = least(cart_items.quantity + excluded.quantity, ${MAX_LINE_QUANTITY}::int),
            price_seen_amount = excluded.price_seen_amount, updated_at = now()
      returning id`,
      tx,
    );
    // Coupons: the member's own choice wins for a store; the guest's fills the gaps
    await tx.execute(sql`update carts m set coupons = g.coupons || m.coupons from carts g where m.id = ${memberId} and g.id = ${guestId}`);
    await tx.delete(schema.carts).where(eq(schema.carts.id, guestId));
    return merged.length;
  });
}


