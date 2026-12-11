/**
 * A store's money (ADR-041). Rows in seller_ledger_entries are only ever inserted. Money
 * from a paid store part waits in "pending" until the return window has passed, then a
 * pair of "release" rows moves what is left to "available". Every function runs inside the
 * caller's transaction; callers that refund or release lock the seller_orders row first.
 */
import { type SQL, sql } from "drizzle-orm";

type Exec = { execute(query: SQL): PromiseLike<unknown> };
const rows = async <T>(ex: Exec, query: SQL) => (await ex.execute(query)) as unknown as T[];

const ONCE = sql`on conflict (seller_order_id, type, bucket) where type in ('sale', 'commission', 'release') do nothing`;

/** Payment succeeded: the store part's total in, the platform fee out, both pending. Safe to call twice. */
export async function recordSale(ex: Exec, sellerOrderId: string): Promise<void> {
  await ex.execute(sql`
    insert into seller_ledger_entries (store_id, seller_order_id, type, bucket, amount, currency)
    select so.store_id, so.id, 'sale', 'pending', so.total_amount, o.currency from seller_orders so
    join orders o on o.id = so.order_id
    where so.id = ${sellerOrderId} and so.total_amount > 0
    ${ONCE}`);
  await ex.execute(sql`
    insert into seller_ledger_entries (store_id, seller_order_id, type, bucket, amount)
    select store_id, id, 'commission', 'pending', -commission_amount from seller_orders
    where id = ${sellerOrderId} and commission_amount > 0
    ${ONCE}`);
}

export type LedgerRefund = { sellerOrderId: string; refundId: string; returnId?: string | null; amount: number; commissionBack: number };

/**
 * Money went back to the buyer: taken from "pending", or from "available" once the store
 * part was released (that balance may go below zero). The fee on it comes back to the store.
 */
export async function recordRefund(ex: Exec, r: LedgerRefund): Promise<void> {
  const [so] = await rows<{ storeId: string; released: boolean }>(
    ex,
    sql`select store_id as "storeId", released_at is not null as released from seller_orders where id = ${r.sellerOrderId}`,
  );
  if (!so) throw new Error(`seller order ${r.sellerOrderId} not found`);
  const bucket = so.released ? "available" : "pending";
  const returnId = r.returnId ?? null;
  await ex.execute(sql`
    insert into seller_ledger_entries (store_id, seller_order_id, refund_id, return_id, type, bucket, amount)
    values (${so.storeId}, ${r.sellerOrderId}, ${r.refundId}, ${returnId}, 'refund', ${bucket}, ${-r.amount})`);
  if (r.commissionBack > 0) {
    await ex.execute(sql`
      insert into seller_ledger_entries (store_id, seller_order_id, refund_id, return_id, type, bucket, amount)
      values (${so.storeId}, ${r.sellerOrderId}, ${r.refundId}, ${returnId}, 'commission_reversal', ${bucket}, ${r.commissionBack})`);
  }
}

/**
 * The return window has passed: what is left in "pending" for this store part moves to
 * "available". Returns false when it was already released. The caller checks the window
 * and that no return is open.
 */
export async function release(ex: Exec, sellerOrderId: string): Promise<boolean> {
  const [so] = await rows<{ storeId: string; releasedAt: string | null }>(
    ex,
    sql`select store_id as "storeId", released_at as "releasedAt" from seller_orders where id = ${sellerOrderId} for update`,
  );
  if (!so || so.releasedAt) return false;
  const [{ net }] = await rows<{ net: number }>(
    ex,
    sql`select coalesce(sum(amount), 0)::int as net from seller_ledger_entries where seller_order_id = ${sellerOrderId} and bucket = 'pending'`,
  );
  if (net !== 0) {
    await ex.execute(sql`
      insert into seller_ledger_entries (store_id, seller_order_id, type, bucket, amount)
      values (${so.storeId}, ${sellerOrderId}, 'release', 'pending', ${-net}), (${so.storeId}, ${sellerOrderId}, 'release', 'available', ${net})
      ${ONCE}`);
  }
  await ex.execute(sql`update seller_orders set released_at = now(), updated_at = now() where id = ${sellerOrderId}`);
  return true;
}

export type Balances = { pending: number; available: number };

export async function balances(ex: Exec, storeId: string): Promise<Balances> {
  const [b] = await rows<Balances>(
    ex,
    sql`select coalesce(sum(amount) filter (where bucket = 'pending'), 0)::int as pending,
               coalesce(sum(amount) filter (where bucket = 'available'), 0)::int as available
        from seller_ledger_entries where store_id = ${storeId}`,
  );
  return b ?? { pending: 0, available: 0 };
}

/**
 * An admin recorded a transfer made outside the system (ADR-047): the amount leaves
 * "available". The caller locks the store row and checks the balance first.
 */
export async function recordPayout(ex: Exec, p: { storeId: string; payoutId: string; amount: number }): Promise<void> {
  await ex.execute(sql`
    insert into seller_ledger_entries (store_id, payout_id, type, bucket, amount, note)
    values (${p.storeId}, ${p.payoutId}, 'payout', 'available', ${-p.amount}, 'payout')`);
}
