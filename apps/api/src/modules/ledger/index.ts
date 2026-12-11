/**
 * What a paid or cancelled store part does to the store's books and the product counts
 * (ADR-041). The ledger rows themselves are written by `ledger` in @repo/db.
 */
import { ledger } from "@repo/db";
import { sql } from "drizzle-orm";
import { rows, type Tx } from "../cart/queries";

/** Payment succeeded: every store part's sale and fee go into the store's pending money; units count as sold. */
export async function recordOrderSales(tx: Tx, orderId: string) {
  const parts = await rows<{ id: string }>(sql`select id from seller_orders where order_id = ${orderId} order by id`, tx);
  for (const p of parts) await ledger.recordSale(tx, p.id);
  await changeSoldCount(tx, sql`so.order_id = ${orderId}`, 1);
}

/** Adds (+1) or takes off (−1) units of the matching order lines from products.sold_count. */
export async function changeSoldCount(tx: Tx, where: ReturnType<typeof sql>, sign: 1 | -1, quantities?: Map<string, number>) {
  const lines = await rows<{ orderItemId: string; productId: string; quantity: number }>(
    sql`select oi.id as "orderItemId", pv.product_id as "productId", oi.quantity
        from order_items oi join seller_orders so on so.id = oi.seller_order_id
        join product_variants pv on pv.id = oi.variant_id where ${where}`,
    tx,
  );
  const perProduct = new Map<string, number>();
  for (const l of lines) {
    const q = quantities ? (quantities.get(l.orderItemId) ?? 0) : l.quantity;
    if (q > 0) perProduct.set(l.productId, (perProduct.get(l.productId) ?? 0) + q);
  }
  for (const [productId, q] of [...perProduct].sort(([a], [b]) => (a < b ? -1 : 1))) {
    await tx.execute(sql`update products set sold_count = greatest(sold_count + ${sign * q}, 0) where id = ${productId}`);
  }
}
