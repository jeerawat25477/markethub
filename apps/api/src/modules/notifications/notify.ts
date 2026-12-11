/**
 * In-app notices for store members (the bell). Written inside the caller's transaction,
 * so a notice exists exactly when the change it reports was committed.
 */
import { sql } from "drizzle-orm";
import type { NotificationType } from "@repo/contracts";
import { enqueueOutbox } from "../../lib/outbox";
import { env } from "../../env";
import { renderNoticeEmail } from "../../lib/email-layout";
import { type Executor, rows } from "../cart/queries";

/** One notice for every member of the store. */
export async function notifyStore(ex: Executor, storeId: string, type: NotificationType, data: Record<string, string | number>, link: string) {
  await ex.execute(sql`
    insert into notifications (user_id, type, data, link)
    select user_id, ${type}, ${JSON.stringify(data)}::jsonb, ${link} from store_members where store_id = ${storeId}`);
}

/**
 * A paid order reached its stores: a notice per member plus one email each
 * (ADR: bell for everything, email for new orders only).
 */
export async function notifyNewOrder(ex: Executor, orderId: string) {
  const stores = await rows<{ sellerOrderId: string; storeId: string; number: string; total: number }>(
    sql`select so.id as "sellerOrderId", so.store_id as "storeId", o.number, so.total_amount as total
        from seller_orders so join orders o on o.id = so.order_id where so.order_id = ${orderId}`,
    ex,
  );
  for (const s of stores) {
    const link = `/seller/orders/${s.sellerOrderId}`;
    await notifyStore(ex, s.storeId, "order.new", { orderNumber: s.number, total: s.total }, link);
    const members = await rows<{ email: string; name: string; locale: string | null }>(
      sql`select u.email, u.name, u.locale from store_members m join "user" u on u.id = m.user_id where m.store_id = ${s.storeId}`,
      ex,
    );
    for (const m of members) {
      const en = m.locale === "en";
      const baht = (s.total / 100).toLocaleString(en ? "en-US" : "th-TH", { minimumFractionDigits: 2 });
      await enqueueOutbox(
        "email.send",
        renderNoticeEmail({
          to: m.email,
          locale: en ? "en" : "th",
          subject: en ? `New order ${s.number}` : `คำสั่งซื้อใหม่ ${s.number}`,
          greeting: en ? `Hi ${m.name},` : `สวัสดีคุณ ${m.name}`,
          heading: en ? "You have a new paid order" : "มีคำสั่งซื้อใหม่ที่ชำระเงินแล้ว",
          paragraphs: en
            ? [`Order ${s.number} for your store has been paid (฿${baht}).`, "Please pack it and add a tracking number when it ships."]
            : [`คำสั่งซื้อ ${s.number} ของร้านคุณชำระเงินแล้ว (฿${baht})`, "กรุณาแพ็กสินค้าและใส่เลขพัสดุเมื่อส่งของ"],
          button: { label: en ? "Open the order" : "เปิดคำสั่งซื้อ", url: `${env.APP_URL}${en ? "/en" : ""}${link}` },
        }),
        ex,
      );
    }
  }
}

/**
 * After stock went down: a `stock.low` notice for each variant now at or below its
 * threshold, to each store member who has no unread notice for that variant yet.
 */
export async function lowStockCheck(ex: Executor, variantIds: string[]) {
  if (!variantIds.length) return;
  await ex.execute(sql`
    insert into notifications (user_id, type, data, link)
    select m.user_id, 'stock.low',
      jsonb_build_object('variantId', pv.id::text, 'title', p.title, 'sku', pv.sku, 'available', (i.on_hand - i.reserved)::int),
      '/seller/products/' || p.id
    from product_variants pv
    join products p on p.id = pv.product_id
    join inventory i on i.variant_id = pv.id
    join store_members m on m.store_id = p.store_id
    where pv.id in (${sql.join(variantIds.map((id) => sql`${id}::uuid`), sql`, `)})
      and pv.is_active and p.status = 'active' and i.on_hand - i.reserved <= i.low_stock_threshold
      and not exists (
        select 1 from notifications n
        where n.user_id = m.user_id and n.type = 'stock.low' and n.read_at is null and n.data->>'variantId' = pv.id::text)`);
}
