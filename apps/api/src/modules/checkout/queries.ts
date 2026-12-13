import { db, schema } from "@repo/db";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { AddressDto, CheckoutBlocker, CheckoutDto, CreateCheckoutBody, ShippingCode, ShippingOptionDto, Totals } from "@repo/contracts";
import { findAddress, listAddresses } from "../account/queries";
import { cartCoupons, type Executor, findCartId, type LineRow, loadLines, loadSingleLine, priceLine, rows } from "../cart/queries";
import { quoteOrder, shippingFee } from "../pricing";
import { checkTypedCode, couponDto, resolveCoupons, ruleOf } from "../coupons/resolve";

/** A checkout page stays usable this long; placing the order needs an open session. */
export const SESSION_TTL_MINUTES = 60;

export type CheckoutErrorCode =
  | "not_found"
  | "session_closed"
  | "blocked"
  | "out_of_stock"
  | "too_many_orders"
  | "unknown_shipping"
  | "coupon_unavailable"
  | "coupon_per_user_limit";

export class CheckoutError extends Error {
  constructor(
    readonly code: CheckoutErrorCode,
    readonly status: 404 | 409 | 422 | 429,
    readonly blockers?: CheckoutBlocker[],
  ) {
    super(code);
  }
}

export type Session = typeof schema.checkoutSessions.$inferSelect;
type Method = typeof schema.shippingMethods.$inferSelect;

const money = (amount: number) => ({ amount, currency: "THB" as const });

export async function createSession(userId: string, body: CreateCheckoutBody): Promise<string> {
  if (body.source === "buy_now") {
    const [variant] = await db.select({ id: schema.productVariants.id }).from(schema.productVariants).where(eq(schema.productVariants.id, body.variantId));
    if (!variant) throw new CheckoutError("not_found", 404);
  }
  const [address] = await listAddresses(userId); // default first
  // From the cart, the coupons chosen there come along (checked again on every quote)
  const cartId = body.source === "cart" ? await findCartId({ userId }) : null;
  const coupons = cartId ? await cartCoupons(cartId) : {};
  const [row] = await db
    .insert(schema.checkoutSessions)
    .values({
      userId,
      source: body.source,
      buyNowVariantId: body.source === "buy_now" ? body.variantId : null,
      buyNowQuantity: body.source === "buy_now" ? body.quantity : null,
      addressId: address?.id ?? null,
      coupons,
      expiresAt: sql`now() + make_interval(mins => ${SESSION_TTL_MINUTES})`,
    })
    .returning({ id: schema.checkoutSessions.id });
  return row!.id;
}

/** The user's open session. `lock` takes a row lock (placing an order). */
export async function getSession(userId: string, id: string, ex: Executor = db, lock = false): Promise<Session> {
  const [row] = await rows<Session & { open: boolean }>(
    sql`select id, user_id as "userId", source, buy_now_variant_id as "buyNowVariantId", buy_now_quantity as "buyNowQuantity",
          address_id as "addressId", shipping, coupons, status, expires_at as "expiresAt", created_at as "createdAt", updated_at as "updatedAt",
          (status = 'open' and expires_at > now()) as open
        from checkout_sessions where id = ${id} and user_id = ${userId} ${lock ? sql`for update` : sql``}`,
    ex,
  );
  if (!row) throw new CheckoutError("not_found", 404);
  if (!row.open) throw new CheckoutError("session_closed", 409);
  return row;
}

/** Active shipping methods per store: a store's own row wins over the marketplace default with the same code. */
async function methodsFor(storeIds: string[], ex: Executor): Promise<Map<string, Method[]>> {
  const result = new Map<string, Method[]>();
  if (!storeIds.length) return result;
  const all = await ex
    .select()
    .from(schema.shippingMethods)
    .where(and(eq(schema.shippingMethods.isActive, true), or(isNull(schema.shippingMethods.storeId), inArray(schema.shippingMethods.storeId, storeIds))))
    .orderBy(schema.shippingMethods.position);
  for (const storeId of storeIds) {
    const byCode = new Map<string, Method>();
    for (const m of all) if (m.storeId === null) byCode.set(m.code, m);
    for (const m of all) if (m.storeId === storeId) byCode.set(m.code, m);
    result.set(storeId, [...byCode.values()].sort((a, b) => a.position - b.position));
  }
  return result;
}

type PricedLine = ReturnType<typeof priceLine> & { row: LineRow };

/**
 * Everything the checkout page shows and the order is built from, priced now from the
 * database: lines per store, chosen shipping, totals and what still blocks the order.
 */
export async function buildQuote(session: Session, urlFor: (key: string) => string, ex: Executor = db) {
  let lines: LineRow[] = [];
  if (session.source === "cart") {
    const cartId = await findCartId({ userId: session.userId }, ex);
    if (cartId) lines = await loadLines(cartId, ex);
  } else {
    lines = await loadSingleLine(session.buyNowVariantId!, session.buyNowQuantity!, ex);
  }

  const stores = new Map<string, { storeId: string; slug: string; name: string; lines: PricedLine[] }>();
  for (const row of lines) {
    const store = stores.get(row.storeId) ?? { storeId: row.storeId, slug: row.storeSlug, name: row.storeName, lines: [] };
    store.lines.push({ ...priceLine(row, urlFor), row });
    stores.set(row.storeId, store);
  }
  const methods = await methodsFor([...stores.keys()], ex);

  const storeIds = new Set(stores.keys());
  const chosen = Object.fromEntries(Object.entries(session.coupons ?? {}).filter(([storeId]) => storeIds.has(storeId)));
  const coupons = await resolveCoupons(chosen, session.userId, ex);

  const groups = [...stores.values()].map((s) => {
    const options = methods.get(s.storeId) ?? [];
    const chosen = options.find((m) => m.code === session.shipping[s.storeId]) ?? options[0];
    if (!chosen) throw new Error(`No shipping method for store ${s.storeId}`);
    const buyable = s.lines.filter((l) => l.purchasable > 0);
    return { ...s, options, chosen, buyable, coupon: coupons.get(s.storeId) };
  });

  const quote = quoteOrder(
    groups.map((g) => ({
      lines: g.buyable.map((l) => ({ quantity: l.purchasable, unitAmount: l.unitAmount, regularAmount: l.regularAmount, line: l })),
      // A store with nothing buyable ships nothing
      shipping: g.buyable.length ? g.chosen : { feeAmount: 0, freeThresholdAmount: null },
      coupon: ruleOf(g.coupon),
    })),
  );

  const address = session.addressId ? await findAddress(session.userId, session.addressId, ex) : null;
  const priced = groups.flatMap((g) => g.lines);
  const blockers: CheckoutBlocker[] = [];
  if (!priced.length) blockers.push("empty");
  if (!address) blockers.push("no_address");
  if (priced.some((l) => l.priceChanged)) blockers.push("price_changed");
  if (priced.some((l) => !l.stockOk)) blockers.push("stock");
  if (groups.some((g, i) => g.coupon && (g.coupon.issue || quote.stores[i]!.couponIssue))) blockers.push("coupon_invalid");

  return { session, groups, quote, address, blockers };
}

export type Quote = Awaited<ReturnType<typeof buildQuote>>;

const totals = (t: { subtotal: number; discount: number; coupon: number; shipping: number; vat: number; total: number }, itemCount: number): Totals => ({
  itemCount,
  subtotal: money(t.subtotal),
  discount: money(t.discount),
  coupon: money(t.coupon),
  shipping: money(t.shipping),
  vat: money(t.vat),
  total: money(t.total),
});

export function toCheckoutDto(q: Quote, addresses: AddressDto[]): CheckoutDto {
  return {
    id: q.session.id,
    source: q.session.source,
    address: q.address,
    addresses,
    groups: q.groups.map((g, i) => {
      const s = q.quote.stores[i]!;
      const itemsAmount = s.subtotal - s.discount;
      const shippingOptions: ShippingOptionDto[] = g.options.map((m) => ({
        code: m.code,
        name: { th: m.nameTh, en: m.nameEn },
        fee: money(shippingFee(m, itemsAmount)),
        baseFee: money(m.feeAmount),
        freeThreshold: m.freeThresholdAmount === null ? null : money(m.freeThresholdAmount),
        etaDaysMin: m.etaDaysMin,
        etaDaysMax: m.etaDaysMax,
      }));
      return {
        storeId: g.storeId,
        store: { slug: g.slug, name: g.name },
        lines: g.lines.map((l) => l.dto),
        shippingOptions,
        shippingCode: g.chosen.code,
        coupon: couponDto(g.coupon, s),
        totals: totals(s, s.lines.reduce((a, l) => a + l.quantity, 0)),
      };
    }),
    totals: totals(q.quote, q.quote.itemCount),
    blockers: q.blockers,
    expiresAt: new Date(q.session.expiresAt).toISOString(),
  };
}

/** Sets the address of a session that has none yet; a session that already has one is left alone. */
export async function adoptAddress(session: Session, addressId: string): Promise<Session> {
  await db
    .update(schema.checkoutSessions)
    .set({ addressId })
    .where(and(eq(schema.checkoutSessions.id, session.id), isNull(schema.checkoutSessions.addressId)));
  return getSession(session.userId, session.id);
}

export async function updateSession(
  userId: string,
  id: string,
  change: { addressId?: string; shipping?: { storeId: string; code: ShippingCode }; coupon?: { storeId: string; code: string | null } },
) {
  await getSession(userId, id);
  const couponCode = change.coupon?.code ? await checkTypedCode(change.coupon.storeId, change.coupon.code, userId, db) : null;
  if (change.addressId && !(await findAddress(userId, change.addressId))) throw new CheckoutError("not_found", 404);
  if (change.shipping) {
    const options = (await methodsFor([change.shipping.storeId], db)).get(change.shipping.storeId) ?? [];
    if (!options.some((m) => m.code === change.shipping!.code)) throw new CheckoutError("unknown_shipping", 422);
  }
  await db
    .update(schema.checkoutSessions)
    .set({
      ...(change.addressId ? { addressId: change.addressId } : {}),
      ...(change.shipping
        ? { shipping: sql`${schema.checkoutSessions.shipping} || jsonb_build_object(${change.shipping.storeId}::text, ${change.shipping.code}::text)` }
        : {}),
      ...(change.coupon
        ? {
            coupons:
              couponCode === null
                ? sql`${schema.checkoutSessions.coupons} - ${change.coupon.storeId}::text`
                : sql`${schema.checkoutSessions.coupons} || jsonb_build_object(${change.coupon.storeId}::text, ${couponCode}::text)`,
          }
        : {}),
    })
    .where(and(eq(schema.checkoutSessions.id, id), eq(schema.checkoutSessions.userId, userId)));
}
