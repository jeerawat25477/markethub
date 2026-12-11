import { randomInt } from "node:crypto";
import { couponUses, schema, settings, stock } from "@repo/db";
import { sql } from "drizzle-orm";
import type { PlaceOrderResponse } from "@repo/contracts";
import { rows, type Tx } from "../cart/queries";
import { buildQuote, CheckoutError, getSession } from "../checkout/queries";
import { env } from "../../env";
import { paymentProvider } from "../payments/provider";
import { commission } from "../pricing";

/** Stock is held this long for an unpaid order (systemPatterns.md). */
export const RESERVATION_MINUTES = 15;
/** Orders one user may place per minute (ADR-007: rate limit at checkout). */
export const ORDERS_PER_MINUTE = 5;

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32: no I, L, O, U

/** e.g. MH-261210-7K3QX9: date in Thailand, then 6 random characters (~10⁹ per day). */
export function orderNumber(now = new Date()): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "2-digit", month: "2-digit", day: "2-digit" })
    .format(now)
    .replaceAll("-", "");
  const random = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `MH-${day}-${random}`;
}

/**
 * Turns a checkout session into an order inside the caller's transaction:
 * re-prices everything from the DB, reserves stock with conditional updates (all or
 * nothing), copies names/prices/address into the order and opens a payment.
 */
export async function placeOrder(tx: Tx, userId: string, sessionId: string, urlFor: (key: string) => string): Promise<PlaceOrderResponse> {
  const session = await getSession(userId, sessionId, tx, true);

  const [recent] = await rows<{ count: number }>(
    sql`select count(*)::int as count from orders where user_id = ${userId} and created_at > now() - interval '1 minute'`,
    tx,
  );
  if (recent!.count >= ORDERS_PER_MINUTE) throw new CheckoutError("too_many_orders", 429);

  const q = await buildQuote(session, urlFor, tx);
  if (q.blockers.length) throw new CheckoutError("blocked", 409, q.blockers);
  const address = q.address!;

  const [order] = await tx
    .insert(schema.orders)
    .values({
      number: orderNumber(),
      userId,
      source: session.source,
      subtotalAmount: q.quote.subtotal,
      discountAmount: q.quote.discount,
      shippingAmount: q.quote.shipping,
      vatAmount: q.quote.vat,
      totalAmount: q.quote.total,
      shippingAddress: { recipientName: address.recipientName, phone: address.phone, line1: address.line1, line2: address.line2, area: address.area },
      paymentExpiresAt: sql`now() + make_interval(mins => ${RESERVATION_MINUTES})`,
    })
    .returning({ id: schema.orders.id, number: schema.orders.number, paymentExpiresAt: schema.orders.paymentExpiresAt });

  const held = q.groups.flatMap((g) => g.buyable.map((l) => ({ variantId: l.row.variantId, quantity: l.purchasable })));
  if (!(await stock.reserve(tx, order!.id, held, order!.paymentExpiresAt))) throw new CheckoutError("out_of_stock", 409);

  // The rate an admin set (ADR-050), read in this transaction; env is only the default
  const commissionBps = await settings.commissionBps(tx, env.COMMISSION_RATE_BPS);
  const couponHolds: couponUses.CouponHold[] = [];
  for (const [i, g] of q.groups.entries()) {
    const s = q.quote.stores[i]!;
    const [sellerOrder] = await tx
      .insert(schema.sellerOrders)
      .values({
        orderId: order!.id,
        storeId: g.storeId,
        storeName: g.name,
        shippingMethod: { code: g.chosen.code, nameTh: g.chosen.nameTh, nameEn: g.chosen.nameEn, etaDaysMin: g.chosen.etaDaysMin, etaDaysMax: g.chosen.etaDaysMax },
        subtotalAmount: s.subtotal,
        discountAmount: s.discount,
        shippingAmount: s.shipping,
        vatAmount: s.vat,
        totalAmount: s.total,
        couponCode: s.coupon > 0 ? g.coupon!.code : null,
        couponAmount: s.coupon,
        // The fee is fixed now, so a later rate change never alters this order (ADR-040)
        commissionBps,
        commissionAmount: commission(s.subtotal - s.discount, commissionBps),
      })
      .returning({ id: schema.sellerOrders.id });
    if (s.coupon > 0) couponHolds.push({ couponId: g.coupon!.coupon!.id, sellerOrderId: sellerOrder!.id, amount: s.coupon });
    await tx.insert(schema.orderItems).values(
      s.lines.map(({ line: l, quantity, lineTotal, discount, vat, coupon }) => ({
        sellerOrderId: sellerOrder!.id,
        variantId: l.row.variantId,
        productSlug: l.row.productSlug,
        productTitle: l.row.title,
        sku: l.row.sku,
        options: l.dto.options.map((o) => ({ name: o.name.th, nameEn: o.name.en, value: o.value })),
        imageKey: l.row.imageKey,
        regularUnitAmount: l.regularAmount,
        unitAmount: l.unitAmount,
        quantity,
        discountAmount: discount,
        lineTotalAmount: lineTotal,
        vatAmount: vat,
        couponAmount: coupon,
      })),
    );
  }

  const couponsHeld = await couponUses.hold(tx, order!.id, userId, couponHolds);
  if (couponsHeld === "unavailable") throw new CheckoutError("coupon_unavailable", 409);
  if (couponsHeld === "per_user_limit") throw new CheckoutError("coupon_per_user_limit", 409);

  const payment = await paymentProvider.createPayment({ orderId: order!.id, number: order!.number, amount: q.quote.total });
  await tx.insert(schema.payments).values({ orderId: order!.id, provider: paymentProvider.name, providerRef: payment.providerRef, amount: q.quote.total });
  await tx.update(schema.checkoutSessions).set({ status: "completed" }).where(sql`id = ${session.id}`);

  return { orderId: order!.id, number: order!.number, paymentUrl: payment.redirectUrl };
}
