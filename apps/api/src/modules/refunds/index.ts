/**
 * Money back for one store part (cancel or return), the only way part of a payment is
 * refunded (ADR-042). Inside the caller's transaction, with the seller order locked:
 * the provider refunds (mock), a `refunds` row is written, the payment becomes partially
 * or fully refunded, and the store's ledger gives up the money and gets the fee back.
 */
import { ledger } from "@repo/db";
import { sql } from "drizzle-orm";
import { audit, type Actor } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { rows, type Tx } from "../cart/queries";
import { assertTransition } from "../orders/state";
import { paymentProvider } from "../payments/provider";
import { commissionReversal } from "../pricing";

export type SellerOrderRefund = {
  sellerOrderId: string;
  /** Money to the buyer (items, plus shipping when the whole part is cancelled). */
  amount: number;
  /** The item money inside `amount`, which decides how much of the fee comes back. */
  itemsAmount: number;
  reason: "cancelled_by_customer" | "cancelled_by_seller" | "return";
  returnId?: string;
  actor: Actor;
};

export async function refundSellerOrder(tx: Tx, r: SellerOrderRefund): Promise<{ refundId: string; commissionBack: number }> {
  const [p] = await rows<{ id: string; status: string; amount: number; providerRef: string; refunded: number }>(
    sql`select p.id, p.status, p.amount, p.provider_ref as "providerRef",
               coalesce((select sum(amount) from refunds where payment_id = p.id and status = 'succeeded'), 0)::int as refunded
        from payments p join seller_orders so on so.order_id = p.order_id
        where so.id = ${r.sellerOrderId} and p.status in ('succeeded', 'partially_refunded') for update of p`,
    tx,
  );
  if (!p) throw new DomainError("not_refundable", 409);
  if (r.amount <= 0 || p.refunded + r.amount > p.amount) throw new DomainError("refund_too_large", 409);

  const result = await paymentProvider.refund({ providerRef: p.providerRef, amount: r.amount });
  assertTransition("refund", "requested", "approved");
  assertTransition("refund", "approved", "succeeded");
  const [refund] = await rows<{ id: string }>(
    sql`insert into refunds (payment_id, amount, status, reason, provider_ref, seller_order_id, return_id)
        values (${p.id}, ${r.amount}, 'succeeded', ${r.reason}, ${result.refundRef}, ${r.sellerOrderId}, ${r.returnId ?? null}) returning id`,
    tx,
  );

  const next = p.refunded + r.amount === p.amount ? "refunded" : "partially_refunded";
  if (next !== p.status) {
    assertTransition("payment", p.status as "succeeded" | "partially_refunded", next);
    await tx.execute(sql`update payments set status = ${next}, updated_at = now() where id = ${p.id}`);
  }

  // Fee back: the same share of the fee as of the store's items refunded so far
  const [so] = await rows<{ commission: number; items: number; refundedItems: number; reversed: number }>(
    sql`select so.commission_amount as commission, (so.subtotal_amount - so.discount_amount) as items,
               coalesce((select sum(r.refund_amount) from returns r where r.seller_order_id = so.id and r.status = 'refunded'), 0)::int as "refundedItems",
               coalesce((select sum(amount) from seller_ledger_entries where seller_order_id = so.id and type = 'commission_reversal'), 0)::int as reversed
        from seller_orders so where so.id = ${r.sellerOrderId}`,
    tx,
  );
  const commissionBack = commissionReversal(
    { commissionAmount: so!.commission, itemsAfterDiscounts: so!.items },
    r.itemsAmount,
    { items: so!.refundedItems, commission: so!.reversed },
  );
  await ledger.recordRefund(tx, { sellerOrderId: r.sellerOrderId, refundId: refund!.id, returnId: r.returnId, amount: r.amount, commissionBack });
  await audit(tx, r.actor, "payment.refund", "seller_order", r.sellerOrderId, {
    refundId: refund!.id,
    amount: r.amount,
    reason: r.reason,
    refundRef: result.refundRef,
    commissionBack,
  });
  return { refundId: refund!.id, commissionBack };
}
