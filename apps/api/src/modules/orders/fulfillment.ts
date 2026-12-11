/**
 * Getting a seller order to the buyer (systemPatterns.md § การจัดส่ง): pack → ship (with
 * a tracking number) → delivered, confirmed by the buyer or automatically after
 * AUTO_DELIVER_DAYS. The order follows: paid → processing at the first pack, and
 * processing → completed once every seller order is delivered.
 */
import { sql } from "drizzle-orm";
import { AUTO_DELIVER_DAYS, type Carrier, trackingUrl } from "@repo/contracts";
import { audit, type Actor } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { enqueueOutbox } from "../../lib/outbox";
import { renderNoticeEmail } from "../../lib/email-layout";
import { env } from "../../env";
import { rows, type Tx } from "../cart/queries";
import { assertTransition, canTransition } from "./state";

export type Locked = {
  id: string;
  orderId: string;
  storeId: string;
  status: "unfulfilled" | "packed" | "shipped" | "delivered" | "cancelled";
  orderStatus: "paid" | "processing" | "completed" | "cancelled";
};

/** Locks the seller order (and reads its order) or throws 404. `storeId` limits it to one store. */
export async function lock(tx: Tx, sellerOrderId: string, scope: { storeId?: string; userId?: string; orderId?: string }): Promise<Locked> {
  const [so] = await rows<Locked>(
    sql`select so.id, so.order_id as "orderId", so.store_id as "storeId", so.fulfillment_status as status, o.status as "orderStatus"
        from seller_orders so join orders o on o.id = so.order_id
        where so.id = ${sellerOrderId}
          ${scope.storeId ? sql`and so.store_id = ${scope.storeId}` : sql``}
          ${scope.userId ? sql`and o.user_id = ${scope.userId}` : sql``}
          ${scope.orderId ? sql`and o.id = ${scope.orderId}` : sql``}
          -- A cancelled order is found only through a part cancelled after payment (so a repeat answers 409, not 404)
          and (o.status in ('paid', 'processing', 'completed') or (o.status = 'cancelled' and so.fulfillment_status = 'cancelled'))
        for update of so, o`,
    tx,
  );
  if (!so) throw new DomainError("not_found", 404);
  return so;
}

function step(so: Locked, to: Locked["status"]) {
  if (!canTransition("fulfillment", so.status, to)) throw new DomainError("wrong_state", 409);
  assertTransition("fulfillment", so.status, to);
}

export async function pack(tx: Tx, storeId: string, actor: Actor, sellerOrderId: string) {
  const so = await lock(tx, sellerOrderId, { storeId });
  step(so, "packed");
  await tx.execute(sql`update seller_orders set fulfillment_status = 'packed', packed_at = now(), updated_at = now() where id = ${so.id}`);
  if (so.orderStatus === "paid") {
    assertTransition("order", "paid", "processing");
    await tx.execute(sql`update orders set status = 'processing', updated_at = now() where id = ${so.orderId}`);
  }
  await audit(tx, actor, "fulfillment.pack", "seller_order", so.id);
}

export async function ship(tx: Tx, storeId: string, actor: Actor, sellerOrderId: string, carrier: Carrier, trackingNumber: string) {
  const so = await lock(tx, sellerOrderId, { storeId });
  step(so, "shipped");
  const [shipment] = await rows<{ id: string }>(
    sql`insert into shipments (seller_order_id, carrier, tracking_number) values (${so.id}, ${carrier}, ${trackingNumber}) returning id`,
    tx,
  );
  await tx.execute(sql`
    insert into shipment_items (shipment_id, order_item_id, quantity)
    select ${shipment!.id}, id, quantity from order_items where seller_order_id = ${so.id}`);
  await tx.execute(sql`update seller_orders set fulfillment_status = 'shipped', shipped_at = now(), updated_at = now() where id = ${so.id}`);
  await audit(tx, actor, "fulfillment.ship", "seller_order", so.id, { carrier, trackingNumber });
  await shippedEmail(tx, so, carrier, trackingNumber);
}

/** The buyer says the parcel arrived. */
export async function confirmReceipt(tx: Tx, userId: string, orderId: string, sellerOrderId: string) {
  const so = await lock(tx, sellerOrderId, { userId, orderId });
  await deliver(tx, so, "customer", { type: "user", id: userId });
}

async function deliver(tx: Tx, so: Locked, by: "customer" | "auto", actor: Actor) {
  step(so, "delivered");
  await tx.execute(sql`update shipments set status = 'delivered', delivered_at = now(), delivered_by = ${by}, updated_at = now() where seller_order_id = ${so.id}`);
  await tx.execute(sql`update seller_orders set fulfillment_status = 'delivered', delivered_at = now(), updated_at = now() where id = ${so.id}`);
  await audit(tx, actor, "fulfillment.deliver", "seller_order", so.id, { by });
  await refreshOrderStatus(tx, so.orderId, so.orderStatus);
}

/**
 * The order follows its store parts: cancelled when every part was cancelled, completed
 * when every part that was not cancelled has been delivered.
 */
export async function refreshOrderStatus(tx: Tx, orderId: string, current: Locked["orderStatus"]) {
  const [c] = await rows<{ total: number; cancelled: number; delivered: number }>(
    sql`select count(*)::int as total,
               count(*) filter (where fulfillment_status = 'cancelled')::int as cancelled,
               count(*) filter (where fulfillment_status = 'delivered')::int as delivered
        from seller_orders where order_id = ${orderId}`,
    tx,
  );
  if (current === "cancelled") return;
  if (c!.cancelled === c!.total && current !== "completed") {
    assertTransition("order", current, "cancelled");
    await tx.execute(sql`update orders set status = 'cancelled', cancelled_at = now(), cancel_reason = 'cancelled_after_payment', updated_at = now() where id = ${orderId}`);
  } else if (c!.delivered > 0 && c!.delivered + c!.cancelled === c!.total && current === "processing") {
    assertTransition("order", "processing", "completed");
    await tx.execute(sql`update orders set status = 'completed', updated_at = now() where id = ${orderId}`);
  }
}

const BATCH = 100;

/** Parcels shipped more than AUTO_DELIVER_DAYS ago count as delivered (worker, hourly). */
export async function autoDeliver(tx: Tx): Promise<number> {
  const due = await rows<{ sellerOrderId: string }>(
    sql`select seller_order_id as "sellerOrderId" from shipments
        where status = 'shipped' and shipped_at < now() - make_interval(days => ${AUTO_DELIVER_DAYS})
        order by shipped_at limit ${BATCH}`,
    tx,
  );
  let done = 0;
  for (const d of due) {
    const so = await lock(tx, d.sellerOrderId, {});
    if (so.status !== "shipped") continue;
    await deliver(tx, so, "auto", { type: "system" });
    done++;
  }
  return done;
}

async function shippedEmail(tx: Tx, so: Locked, carrier: Carrier, trackingNumber: string) {
  const [buyer] = await rows<{ email: string; name: string; locale: string | null; number: string; storeName: string }>(
    sql`select u.email, u.name, u.locale, o.number, so.store_name as "storeName"
        from seller_orders so join orders o on o.id = so.order_id join "user" u on u.id = o.user_id where so.id = ${so.id}`,
    tx,
  );
  if (!buyer) return;
  const en = buyer.locale === "en";
  const link = trackingUrl(carrier, trackingNumber);
  await enqueueOutbox(
    "email.send",
    renderNoticeEmail({
      to: buyer.email,
      locale: en ? "en" : "th",
      subject: en ? `Your order ${buyer.number} has shipped` : `คำสั่งซื้อ ${buyer.number} จัดส่งแล้ว`,
      greeting: en ? `Hi ${buyer.name},` : `สวัสดีคุณ ${buyer.name}`,
      heading: en ? "Your parcel is on its way" : "พัสดุของคุณกำลังเดินทาง",
      paragraphs: [
        en ? `${buyer.storeName} has shipped your items.` : `ร้าน ${buyer.storeName} จัดส่งสินค้าให้คุณแล้ว`,
        en ? `Tracking number: ${trackingNumber}` : `เลขพัสดุ: ${trackingNumber}`,
        ...(link ? [en ? `Track it: ${link}` : `ติดตามพัสดุ: ${link}`] : []),
      ],
      button: { label: en ? "View order" : "ดูคำสั่งซื้อ", url: `${env.APP_URL}${en ? "/en" : ""}/account/orders/${so.orderId}` },
    }),
    tx,
  );
}
