/**
 * The return flow (ADR-043): the buyer asks within RETURN_WINDOW_DAYS of delivery → the
 * store approves or rejects → the buyer ships back with a tracking number → the store
 * confirms it arrived (and may put the units back in stock) → the money goes back.
 * Every step locks the return row and checks the "return" state machine.
 */
import { stock } from "@repo/db";
import { sql } from "drizzle-orm";
import { type Carrier, type CreateReturnBody, RETURN_WINDOW_DAYS, type ReturnDto } from "@repo/contracts";
import { audit, type Actor } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { enqueueOutbox } from "../../lib/outbox";
import { renderNoticeEmail } from "../../lib/email-layout";
import { env } from "../../env";
import { rows, type Tx } from "../cart/queries";
import { changeSoldCount } from "../ledger";
import { notifyStore } from "../notifications/notify";
import { assertTransition, canTransition } from "../orders/state";
import { returnLineAmount } from "../pricing";
import { refundSellerOrder } from "../refunds";
import { returnedSoFar } from "./queries";

type Status = ReturnDto["status"];
type LockedReturn = { id: string; status: Status; sellerOrderId: string; orderId: string; storeId: string; userId: string; refundAmount: number; number: string };

/** The buyer asks to return some units of a delivered store part. */
export async function requestReturn(tx: Tx, userId: string, orderId: string, sellerOrderId: string, body: CreateReturnBody): Promise<string> {
  const [so] = await rows<{ id: string; storeId: string; status: string; open: boolean; number: string }>(
    sql`select so.id, so.store_id as "storeId", so.fulfillment_status as status, o.number,
          (so.delivered_at + make_interval(days => ${RETURN_WINDOW_DAYS})) > now() as open
        from seller_orders so join orders o on o.id = so.order_id
        where so.id = ${sellerOrderId} and o.id = ${orderId} and o.user_id = ${userId}
        for update of so`,
    tx,
  );
  if (!so) throw new DomainError("not_found", 404);
  if (so.status !== "delivered") throw new DomainError("wrong_state", 409);
  if (!so.open) throw new DomainError("return_window_closed", 409);
  const [busy] = await rows(
    sql`select 1 from returns where seller_order_id = ${so.id} and status in ('requested', 'approved', 'shipped_back', 'received')`,
    tx,
  );
  if (busy) throw new DomainError("return_open", 409);

  const lines = await rows<{ id: string; quantity: number; lineTotalAmount: number; couponAmount: number }>(
    sql`select id, quantity, line_total_amount as "lineTotalAmount", coupon_amount as "couponAmount" from order_items where seller_order_id = ${so.id}`,
    tx,
  );
  const done = await returnedSoFar(tx, so.id);
  const wanted = new Map<string, number>();
  for (const i of body.items) wanted.set(i.orderItemId, (wanted.get(i.orderItemId) ?? 0) + i.quantity);
  const picked: { orderItemId: string; quantity: number; amount: number }[] = [];
  for (const [orderItemId, quantity] of wanted) {
    const line = lines.find((l) => l.id === orderItemId);
    if (!line) throw new DomainError("unknown_item", 422);
    const already = done.get(orderItemId) ?? { quantity: 0, amount: 0 };
    if (already.quantity + quantity > line.quantity) throw new DomainError("too_many", 409);
    picked.push({ orderItemId, quantity, amount: returnLineAmount(line, quantity, already) });
  }
  const refundAmount = picked.reduce((a, p) => a + p.amount, 0);
  if (refundAmount <= 0) throw new DomainError("not_refundable", 409);

  const [r] = await rows<{ id: string }>(
    sql`insert into returns (seller_order_id, order_id, user_id, reason, note, refund_amount)
        values (${so.id}, ${orderId}, ${userId}, ${body.reason}, ${body.note.trim()}, ${refundAmount}) returning id`,
    tx,
  );
  for (const p of picked) {
    await tx.execute(sql`insert into return_items (return_id, order_item_id, quantity, amount) values (${r!.id}, ${p.orderItemId}, ${p.quantity}, ${p.amount})`);
  }
  await audit(tx, { type: "user", id: userId }, "return.request", "return", r!.id, { sellerOrderId: so.id, refundAmount, reason: body.reason });
  await notifyStore(tx, so.storeId, "return.requested", { orderNumber: so.number }, `/seller/returns/${r!.id}`);
  return r!.id;
}

async function lockReturn(tx: Tx, id: string, scope: { userId?: string; storeId?: string }): Promise<LockedReturn> {
  const [r] = await rows<LockedReturn>(
    sql`select r.id, r.status, r.seller_order_id as "sellerOrderId", r.order_id as "orderId", so.store_id as "storeId",
          r.user_id as "userId", r.refund_amount as "refundAmount", o.number
        from returns r join seller_orders so on so.id = r.seller_order_id join orders o on o.id = r.order_id
        where r.id = ${id}
          ${scope.userId ? sql`and r.user_id = ${scope.userId}` : sql``}
          ${scope.storeId ? sql`and so.store_id = ${scope.storeId}` : sql``}
        for update of r, so`,
    tx,
  );
  if (!r) throw new DomainError("not_found", 404);
  return r;
}

function step(r: LockedReturn, to: Status) {
  if (!canTransition("return", r.status, to)) throw new DomainError("wrong_state", 409);
  assertTransition("return", r.status, to);
}

/** The buyer withdraws a request (before shipping it back). */
export async function cancelReturn(tx: Tx, userId: string, id: string) {
  const r = await lockReturn(tx, id, { userId });
  step(r, "cancelled");
  await tx.execute(sql`update returns set status = 'cancelled', closed_at = now(), updated_at = now() where id = ${r.id}`);
  await audit(tx, { type: "user", id: userId }, "return.cancel", "return", r.id);
}

export async function approveReturn(tx: Tx, storeId: string, actor: Actor, id: string) {
  const r = await lockReturn(tx, id, { storeId });
  step(r, "approved");
  await tx.execute(sql`update returns set status = 'approved', approved_at = now(), updated_at = now() where id = ${r.id}`);
  await audit(tx, actor, "return.approve", "return", r.id);
  await buyerEmail(tx, r, "approved");
}

export async function rejectReturn(tx: Tx, storeId: string, actor: Actor, id: string, reason: string) {
  const r = await lockReturn(tx, id, { storeId });
  step(r, "rejected");
  await tx.execute(sql`update returns set status = 'rejected', reject_reason = ${reason.trim()}, closed_at = now(), updated_at = now() where id = ${r.id}`);
  await audit(tx, actor, "return.reject", "return", r.id, { reason });
  await buyerEmail(tx, r, "rejected", reason.trim());
}

/** The buyer sent the parcel back. */
export async function shipBack(tx: Tx, userId: string, id: string, carrier: Carrier, trackingNumber: string) {
  const r = await lockReturn(tx, id, { userId });
  step(r, "shipped_back");
  await tx.execute(sql`
    update returns set status = 'shipped_back', return_carrier = ${carrier}, return_tracking = ${trackingNumber},
      shipped_back_at = now(), updated_at = now() where id = ${r.id}`);
  await audit(tx, { type: "user", id: userId }, "return.ship_back", "return", r.id, { carrier, trackingNumber });
  await notifyStore(tx, r.storeId, "return.shipped_back", { orderNumber: r.number }, `/seller/returns/${r.id}`);
}

/** The store got the parcel: units back in stock if it says so, then the refund. */
export async function receiveReturn(tx: Tx, storeId: string, actor: Actor, id: string, restock: boolean) {
  const r = await lockReturn(tx, id, { storeId });
  step(r, "received");
  await tx.execute(sql`update returns set status = 'received', restocked = ${restock}, received_at = now(), updated_at = now() where id = ${r.id}`);
  // Same lock order as cancel and refunds: the seller order after the return
  await tx.execute(sql`select id from seller_orders where id = ${r.sellerOrderId} for update`);
  const lines = await rows<{ orderItemId: string; variantId: string | null; quantity: number }>(
    sql`select ri.order_item_id as "orderItemId", oi.variant_id as "variantId", ri.quantity
        from return_items ri join order_items oi on oi.id = ri.order_item_id where ri.return_id = ${r.id}`,
    tx,
  );
  if (restock) {
    await stock.restock(
      tx,
      r.orderId,
      lines.filter((l) => l.variantId).map((l) => ({ variantId: l.variantId!, quantity: l.quantity })),
      "return",
      `return ${r.id}`,
    );
  }
  await changeSoldCount(tx, sql`so.id = ${r.sellerOrderId}`, -1, new Map(lines.map((l) => [l.orderItemId, l.quantity])));
  await refundSellerOrder(tx, { sellerOrderId: r.sellerOrderId, amount: r.refundAmount, itemsAmount: r.refundAmount, reason: "return", returnId: r.id, actor });
  step({ ...r, status: "received" }, "refunded");
  await tx.execute(sql`update returns set status = 'refunded', closed_at = now(), updated_at = now() where id = ${r.id}`);
  await audit(tx, actor, "return.receive", "return", r.id, { restock, refundAmount: r.refundAmount });
  await buyerEmail(tx, r, "refunded");
}

async function buyerEmail(tx: Tx, r: LockedReturn, kind: "approved" | "rejected" | "refunded", reason = "") {
  const [b] = await rows<{ email: string; name: string; locale: string | null; storeName: string }>(
    sql`select u.email, u.name, u.locale, so.store_name as "storeName" from returns rt join "user" u on u.id = rt.user_id
        join seller_orders so on so.id = rt.seller_order_id where rt.id = ${r.id}`,
    tx,
  );
  if (!b) return;
  const en = b.locale === "en";
  const baht = (r.refundAmount / 100).toLocaleString(en ? "en-US" : "th-TH", { minimumFractionDigits: 2 });
  const text = {
    approved: {
      subject: en ? `Return approved for order ${r.number}` : `อนุมัติคำขอคืนสินค้า คำสั่งซื้อ ${r.number}`,
      heading: en ? "Please send the items back" : "กรุณาส่งสินค้าคืน",
      lines: en
        ? [`${b.storeName} approved your return.`, "Ship the items back and add the tracking number on your order page."]
        : [`ร้าน ${b.storeName} อนุมัติคำขอคืนสินค้าแล้ว`, "ส่งสินค้ากลับแล้วใส่เลขพัสดุในหน้าคำสั่งซื้อ"],
    },
    rejected: {
      subject: en ? `Return not accepted for order ${r.number}` : `คำขอคืนสินค้าไม่ได้รับการอนุมัติ คำสั่งซื้อ ${r.number}`,
      heading: en ? "Your return was not accepted" : "คำขอคืนสินค้าไม่ได้รับการอนุมัติ",
      lines: en ? [`${b.storeName}: ${reason}`] : [`ร้าน ${b.storeName}: ${reason}`],
    },
    refunded: {
      subject: en ? `Refund for order ${r.number}` : `คืนเงินคำสั่งซื้อ ${r.number}`,
      heading: en ? "Your refund is on its way" : "คืนเงินเรียบร้อย",
      lines: en
        ? [`${b.storeName} received the items you sent back.`, `฿${baht} goes back to your payment method (test payment: no real money moves).`]
        : [`ร้าน ${b.storeName} ได้รับสินค้าที่คุณส่งคืนแล้ว`, `คืนเงิน ฿${baht} ไปยังช่องทางที่ชำระ (ระบบชำระเงินทดสอบ ไม่มีการโอนเงินจริง)`],
    },
  }[kind];
  await enqueueOutbox(
    "email.send",
    renderNoticeEmail({
      to: b.email,
      locale: en ? "en" : "th",
      subject: text.subject,
      greeting: en ? `Hi ${b.name},` : `สวัสดีคุณ ${b.name}`,
      heading: text.heading,
      paragraphs: text.lines,
      button: { label: en ? "View order" : "ดูคำสั่งซื้อ", url: `${env.APP_URL}${en ? "/en" : ""}/account/orders/${r.orderId}` },
    }),
    tx,
  );
}
