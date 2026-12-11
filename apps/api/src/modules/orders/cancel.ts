/**
 * Cancelling one store part after payment (ADR-042): the buyer before the store packs,
 * the store before it ships (with a reason). One transaction: the part is cancelled, its
 * units go back on hand, its coupon use is given back, the buyer gets the part's whole
 * total back (shipping included) and the store's ledger gives the money up.
 */
import { couponUses, stock } from "@repo/db";
import { sql } from "drizzle-orm";
import { audit, type Actor } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { enqueueOutbox } from "../../lib/outbox";
import { renderNoticeEmail } from "../../lib/email-layout";
import { env } from "../../env";
import { rows, type Tx } from "../cart/queries";
import { changeSoldCount } from "../ledger";
import { notifyStore } from "../notifications/notify";
import { refundSellerOrder } from "../refunds";
import { lock, type Locked, refreshOrderStatus } from "./fulfillment";
import { assertTransition, canTransition } from "./state";

export type CancelBy = { by: "customer"; userId: string; orderId: string } | { by: "seller"; storeId: string; actor: Actor };

/** Statuses each side may cancel from. */
const ALLOWED: Record<CancelBy["by"], Locked["status"][]> = { customer: ["unfulfilled"], seller: ["unfulfilled", "packed"] };

export async function cancelSellerOrder(tx: Tx, sellerOrderId: string, who: CancelBy, reason: string) {
  const so = await lock(tx, sellerOrderId, who.by === "customer" ? { userId: who.userId, orderId: who.orderId } : { storeId: who.storeId });
  if (!ALLOWED[who.by].includes(so.status) || !canTransition("fulfillment", so.status, "cancelled")) throw new DomainError("wrong_state", 409);
  assertTransition("fulfillment", so.status, "cancelled");
  const actor: Actor = who.by === "customer" ? { type: "user", id: who.userId } : who.actor;

  await tx.execute(sql`
    update seller_orders set fulfillment_status = 'cancelled', cancelled_at = now(), cancelled_by = ${who.by},
      cancel_reason = ${reason}, updated_at = now() where id = ${so.id}`);

  const lines = await rows<{ variantId: string; quantity: number }>(
    sql`select variant_id as "variantId", quantity from order_items where seller_order_id = ${so.id} and variant_id is not null`,
    tx,
  );
  await stock.restock(tx, so.orderId, lines, "cancel", `cancelled by ${who.by}`);
  await couponUses.releaseSellerOrder(tx, so.id);
  await changeSoldCount(tx, sql`so.id = ${so.id}`, -1);

  const [money] = await rows<{ total: number; items: number }>(
    sql`select total_amount as total, (subtotal_amount - discount_amount) as items from seller_orders where id = ${so.id}`,
    tx,
  );
  if (money!.total > 0) {
    await refundSellerOrder(tx, {
      sellerOrderId: so.id,
      amount: money!.total,
      itemsAmount: money!.items,
      reason: who.by === "customer" ? "cancelled_by_customer" : "cancelled_by_seller",
      actor,
    });
  }
  await refreshOrderStatus(tx, so.orderId, so.orderStatus);
  await audit(tx, actor, "order.cancel", "seller_order", so.id, { by: who.by, reason });

  if (who.by === "customer") {
    const [o] = await rows<{ number: string }>(sql`select number from orders where id = ${so.orderId}`, tx);
    await notifyStore(tx, so.storeId, "order.cancelled", { orderNumber: o!.number }, `/seller/orders/${so.id}`);
  }
  await cancelledEmail(tx, so.id, who.by, reason, money!.total);
}

async function cancelledEmail(tx: Tx, sellerOrderId: string, by: CancelBy["by"], reason: string, amount: number) {
  const [b] = await rows<{ email: string; name: string; locale: string | null; number: string; storeName: string; orderId: string }>(
    sql`select u.email, u.name, u.locale, o.number, so.store_name as "storeName", o.id as "orderId"
        from seller_orders so join orders o on o.id = so.order_id join "user" u on u.id = o.user_id where so.id = ${sellerOrderId}`,
    tx,
  );
  if (!b) return;
  const en = b.locale === "en";
  const baht = (amount / 100).toLocaleString(en ? "en-US" : "th-TH", { minimumFractionDigits: 2 });
  await enqueueOutbox(
    "email.send",
    renderNoticeEmail({
      to: b.email,
      locale: en ? "en" : "th",
      subject: en ? `Order ${b.number}: items from ${b.storeName} cancelled` : `คำสั่งซื้อ ${b.number}: ยกเลิกสินค้าจากร้าน ${b.storeName}`,
      greeting: en ? `Hi ${b.name},` : `สวัสดีคุณ ${b.name}`,
      heading: en ? "Cancelled and refunded" : "ยกเลิกและคืนเงินแล้ว",
      paragraphs: [
        by === "customer"
          ? en ? `You cancelled the items from ${b.storeName}.` : `คุณยกเลิกสินค้าจากร้าน ${b.storeName} แล้ว`
          : en ? `${b.storeName} cancelled your items: ${reason}` : `ร้าน ${b.storeName} ยกเลิกสินค้าของคุณ: ${reason}`,
        en ? `฿${baht} goes back to your payment method (test payment: no real money moves).` : `คืนเงิน ฿${baht} ไปยังช่องทางที่ชำระ (ระบบชำระเงินทดสอบ ไม่มีการโอนเงินจริง)`,
      ],
      button: { label: en ? "View order" : "ดูคำสั่งซื้อ", url: `${env.APP_URL}${en ? "/en" : ""}/account/orders/${b.orderId}` },
    }),
    tx,
  );
}
