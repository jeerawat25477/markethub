import { couponUses, schema, stock } from "@repo/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@repo/db";
import { env } from "../../env";
import { audit } from "../../lib/audit";
import { enqueueOutbox } from "../../lib/outbox";
import { findCartId, rows, type Tx } from "../cart/queries";
import { recordOrderSales } from "../ledger";
import { lowStockCheck, notifyNewOrder } from "../notifications/notify";
import { renderOrderEmail } from "../orders/emails";
import { assertTransition } from "../orders/state";
import { paymentProvider, type ProviderEvent } from "./provider";

export type SettleResult = "duplicate" | "ignored" | "paid" | "failed" | "refunded";

export class PaymentNotFound extends Error {}

type PaymentRow = { id: string; orderId: string; status: "pending" | "succeeded" | "failed" | "partially_refunded" | "refunded"; amount: number; providerRef: string };
type OrderRow = { id: string; userId: string; number: string; status: "pending_payment" | "paid" | "processing" | "completed" | "cancelled"; source: "cart" | "buy_now"; totalAmount: number };

/**
 * Applies a verified provider event once (systemPatterns.md § สต็อก, ADR for late payments):
 * - succeeded with stock still reserved → sale, order paid, cart lines removed, email
 * - succeeded after the reservation was released → take the stock again if it is still
 *   there; otherwise refund automatically and cancel the order
 * - failed → release the stock and cancel the order (the cart keeps its lines)
 * A repeated event id is recorded once and does nothing the second time.
 */
export async function settle(event: ProviderEvent): Promise<SettleResult> {
  return db.transaction(async (tx) => {
    const [payment] = await rows<PaymentRow>(
      sql`select id, order_id as "orderId", status, amount, provider_ref as "providerRef" from payments where provider_ref = ${event.providerRef} for update`,
      tx,
    );
    if (!payment) throw new PaymentNotFound(event.providerRef);

    const [recorded] = await tx
      .insert(schema.paymentEvents)
      .values({ paymentId: payment.id, providerEventId: event.eventId, type: event.type, payload: event })
      .onConflictDoNothing()
      .returning({ id: schema.paymentEvents.id });
    if (!recorded) return "duplicate";

    const [order] = await rows<OrderRow>(
      sql`select id, user_id as "userId", number, status, source, total_amount as "totalAmount" from orders where id = ${payment.orderId} for update`,
      tx,
    );
    // Only a pending payment can change; a late or repeated result is kept as an event only
    if (payment.status !== "pending" || !order) return "ignored";
    if (event.amount !== payment.amount) {
      await audit(tx, { type: "system" }, "payment.amount_mismatch", "payment", payment.id, { expected: payment.amount, got: event.amount });
      return "ignored";
    }

    if (event.type === "payment.failed") {
      assertTransition("payment", "pending", "failed");
      await tx.update(schema.payments).set({ status: "failed" }).where(eq(schema.payments.id, payment.id));
      if (order.status === "pending_payment") {
        assertTransition("order", "pending_payment", "cancelled");
        await stock.release(tx, order.id);
      await couponUses.release(tx, order.id);
        await cancel(tx, order.id, "payment_failed");
      }
      return "failed";
    }

    assertTransition("payment", "pending", "succeeded");
    await tx.update(schema.payments).set({ status: "succeeded", succeededAt: sql`now()` }).where(eq(schema.payments.id, payment.id));

    if (order.status === "pending_payment" && (await stock.commitSale(tx, order.id))) {
      assertTransition("order", "pending_payment", "paid");
      await tx.update(schema.orders).set({ status: "paid", paidAt: sql`now()` }).where(eq(schema.orders.id, order.id));
      await couponUses.redeem(tx, order.id);
      await recordOrderSales(tx, order.id);
      if (order.source === "cart") await removeBoughtFromCart(tx, order);
      await notify(tx, order, "confirmed");
      await notifyNewOrder(tx, order.id);
      const sold = await rows<{ variantId: string }>(sql`select variant_id as "variantId" from stock_reservations where order_id = ${order.id}`, tx);
      await lowStockCheck(tx, sold.map((s) => s.variantId));
      return "paid";
    }

    // Paid, but the goods are gone (or the order was already cancelled): give the money back
    const refund = await paymentProvider.refund({ providerRef: payment.providerRef, amount: payment.amount });
    assertTransition("refund", "requested", "approved");
    assertTransition("refund", "approved", "succeeded");
    await tx.insert(schema.refunds).values({
      paymentId: payment.id,
      amount: payment.amount,
      status: "succeeded",
      reason: "out_of_stock_after_payment",
      providerRef: refund.refundRef,
    });
    assertTransition("payment", "succeeded", "refunded");
    await tx.update(schema.payments).set({ status: "refunded" }).where(eq(schema.payments.id, payment.id));
    if (order.status === "pending_payment") {
      assertTransition("order", "pending_payment", "cancelled");
      await stock.release(tx, order.id);
        await couponUses.release(tx, order.id);
      await cancel(tx, order.id, "out_of_stock_after_payment");
    }
    await audit(tx, { type: "system" }, "payment.auto_refund", "order", order.id, {
      paymentId: payment.id,
      amount: payment.amount,
      refundRef: refund.refundRef,
      reason: "out_of_stock_after_payment",
    });
    await notify(tx, order, "refunded");
    return "refunded";
  });
}

async function cancel(tx: Tx, orderId: string, reason: string) {
  await tx.update(schema.orders).set({ status: "cancelled", cancelledAt: sql`now()`, cancelReason: reason }).where(eq(schema.orders.id, orderId));
}

/** The order came from the cart: its variants leave the cart now that they are bought. */
async function removeBoughtFromCart(tx: Tx, order: OrderRow) {
  const cartId = await findCartId({ userId: order.userId }, tx);
  if (!cartId) return;
  const bought = await rows<{ variantId: string }>(
    sql`select oi.variant_id as "variantId" from order_items oi join seller_orders so on so.id = oi.seller_order_id
        where so.order_id = ${order.id} and oi.variant_id is not null`,
    tx,
  );
  if (!bought.length) return;
  await tx
    .delete(schema.cartItems)
    .where(and(eq(schema.cartItems.cartId, cartId), inArray(schema.cartItems.variantId, bought.map((b) => b.variantId))));
  // A store's coupon was used on this order: drop it once nothing of that store is left in the cart,
  // so it does not come back (and block checkout) the next time the shopper buys there
  await tx.execute(sql`
    update carts c set coupons = c.coupons - coalesce((
      select array_agg(so.store_id::text) from seller_orders so
      where so.order_id = ${order.id} and not exists (
        select 1 from cart_items ci join product_variants v on v.id = ci.variant_id join products p on p.id = v.product_id
        where ci.cart_id = c.id and p.store_id = so.store_id)
    ), '{}'::text[])
    where c.id = ${cartId}`);
}

async function notify(tx: Tx, order: OrderRow, kind: "confirmed" | "refunded") {
  const [user] = await rows<{ email: string; name: string; locale: string | null }>(sql`select email, name, locale from "user" where id = ${order.userId}`, tx);
  if (!user) return;
  const items = await rows<{ title: string; quantity: number; lineTotal: number }>(
    sql`select oi.product_title as title, oi.quantity, oi.line_total_amount as "lineTotal"
        from order_items oi join seller_orders so on so.id = oi.seller_order_id where so.order_id = ${order.id} order by so.store_name, oi.created_at`,
    tx,
  );
  const [{ coupon }] = (await rows<{ coupon: number }>(
    sql`select coalesce(sum(coupon_amount), 0)::int as coupon from seller_orders where order_id = ${order.id}`,
    tx,
  )) as [{ coupon: number }];
  const locale = user.locale === "en" ? "en" : "th";
  const url = `${env.APP_URL}${locale === "en" ? "/en" : ""}/account/orders/${order.id}`;
  await enqueueOutbox(
    "email.send",
    renderOrderEmail({ kind, to: user.email, name: user.name, locale, number: order.number, total: order.totalAmount, coupon, url, items }),
    tx,
  );
}
