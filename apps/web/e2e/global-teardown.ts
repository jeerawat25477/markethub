import { resolve } from "node:path";
import postgres from "postgres";

/**
 * Removes the accounts E2E created (…@example.test). Their orders go first (orders keep
 * users from being deleted); sessions, addresses and carts cascade. Stock still held for
 * unpaid orders is released first, with a movement, so the inventory history still adds up.
 * Coupon uses of those orders are given back. Stores opened by test sellers go with their
 * products and coupons (files stay in the dev bucket); notifications go with the users.
 * Returns, refunds, reviews and ledger rows cascade with their orders and stores.
 */
export default async function globalTeardown() {
  if (!process.env.E2E_DATABASE_URL && !process.env.DATABASE_URL) {
    try {
      // Playwright runs from apps/web (bun run e2e)
      process.loadEnvFile(resolve(process.cwd(), "../../.env"));
    } catch {
      return; // no local env: nothing to clean
    }
  }
  const sql = postgres((process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL)!, { max: 1, onnotice: () => {} });
  try {
    const removed = await sql.begin(async (tx) => {
      const users = tx`select id from "user" where email like 'e2e-%@example.test'`;
      const orders = tx`select id from orders where user_id in (${users})`;
      const payments = tx`select id from payments where order_id in (${orders})`;
      const held = await tx`
        update stock_reservations set status = 'released'
        where status = 'active' and order_id in (${orders})
        returning order_id, variant_id, quantity`;
      for (const r of held) {
        await tx`update inventory set reserved = reserved - ${r.quantity}, updated_at = now() where variant_id = ${r.variant_id}`;
        await tx`insert into inventory_movements (variant_id, delta_on_hand, delta_reserved, reason, order_id, note)
          values (${r.variant_id}, 0, ${-r.quantity}, 'release', ${r.order_id}, 'e2e teardown')`;
      }
      // Coupon uses of these orders give their slot back (redemptions go with the orders)
      await tx`
        update coupons c set used_count = c.used_count - r.n
        from (select coupon_id, count(*)::int as n from coupon_redemptions
              where order_id in (${orders}) and status in ('reserved', 'redeemed') group by coupon_id) r
        where c.id = r.coupon_id`;
      await tx`delete from payment_events where payment_id in (${payments})`;
      await tx`delete from refunds where payment_id in (${payments})`;
      await tx`delete from payments where order_id in (${orders})`;
      await tx`delete from orders where user_id in (${users})`;
      // Stores opened by test sellers: products block store deletion, and their pictures block media rows
      const stores = tx`select store_id from store_members where user_id in (${users})`;
      await tx`delete from products where store_id in (${stores})`;
      await tx`delete from media_assets where store_id in (${stores})`;
      await tx`delete from stores where id in (${stores})`;
      return tx`delete from "user" where email like 'e2e-%@example.test'`;
    });
    console.log(`[e2e] removed ${removed.count} test users`);
  } finally {
    await sql.end();
  }
}
