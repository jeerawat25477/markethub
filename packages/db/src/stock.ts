/**
 * Stock changes for orders (systemPatterns.md § สต็อก). Every function runs inside the
 * caller's transaction, changes `inventory` with conditional updates only (so stock can
 * never go negative, whatever the timing) and writes an `inventory_movements` row for
 * each change. Used by the API (orders, payment webhooks, seller stock) and the worker (expiry).
 */
import { type SQL, sql } from "drizzle-orm";

type Exec = { execute(query: SQL): PromiseLike<unknown> };
const rows = async <T>(ex: Exec, query: SQL) => (await ex.execute(query)) as unknown as T[];

export type StockLine = { variantId: string; quantity: number };

/** Locks in the same order everywhere (by variant id) so two orders cannot deadlock. */
const sorted = (lines: StockLine[]) => [...lines].sort((a, b) => (a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0));

/**
 * Holds stock for an unpaid order until `expiresAt`. Returns false, having changed
 * nothing that the caller's rollback will not undo, when any line has too little stock.
 */
export async function reserve(ex: Exec, orderId: string, lines: StockLine[], expiresAt: Date): Promise<boolean> {
  const until = expiresAt.toISOString(); // raw SQL params do not serialize Date
  for (const l of sorted(lines)) {
    const updated = await rows(
      ex,
      sql`update inventory set reserved = reserved + ${l.quantity}, updated_at = now()
          where variant_id = ${l.variantId} and on_hand - reserved >= ${l.quantity} returning variant_id`,
    );
    if (!updated.length) return false;
    await ex.execute(
      sql`insert into stock_reservations (order_id, variant_id, quantity, expires_at) values (${orderId}, ${l.variantId}, ${l.quantity}, ${until}::timestamptz)`,
    );
    await ex.execute(
      sql`insert into inventory_movements (variant_id, delta_reserved, reason, order_id) values (${l.variantId}, ${l.quantity}, 'reserve', ${orderId})`,
    );
  }
  return true;
}

/** Gives back the order's active reservations (payment failed, expired or cancelled). Returns units released. */
export async function release(ex: Exec, orderId: string): Promise<number> {
  const held = await rows<StockLine & { id: string }>(
    ex,
    sql`select id, variant_id as "variantId", quantity from stock_reservations
        where order_id = ${orderId} and status = 'active' order by variant_id for update`,
  );
  for (const r of held) {
    await ex.execute(sql`update inventory set reserved = reserved - ${r.quantity}, updated_at = now() where variant_id = ${r.variantId}`);
    await ex.execute(sql`update stock_reservations set status = 'released', updated_at = now() where id = ${r.id}`);
    await ex.execute(
      sql`insert into inventory_movements (variant_id, delta_reserved, reason, order_id) values (${r.variantId}, ${-r.quantity}, 'release', ${orderId})`,
    );
  }
  return held.reduce((sum, r) => sum + r.quantity, 0);
}

/**
 * Payment succeeded: turns the order's stock into a sale. With every reservation still
 * active, the reserved units are taken off on_hand. When the reservations were already
 * released (paid after the time limit), it tries to take the units again from the
 * stock available now; false means there is not enough and nothing was changed.
 */
export async function commitSale(ex: Exec, orderId: string): Promise<boolean> {
  const reservations = await rows<StockLine & { id: string; status: string }>(
    ex,
    sql`select id, variant_id as "variantId", quantity, status from stock_reservations
        where order_id = ${orderId} and status in ('active', 'released') order by variant_id for update`,
  );
  // Try everything first, inside a savepoint, so a shortfall undoes the partial work
  try {
    await ex.execute(sql`savepoint commit_sale`);
    for (const r of reservations) {
      const active = r.status === "active";
      const updated = await rows(
        ex,
        active
          ? sql`update inventory set on_hand = on_hand - ${r.quantity}, reserved = reserved - ${r.quantity}, updated_at = now()
                where variant_id = ${r.variantId} and reserved >= ${r.quantity} and on_hand >= ${r.quantity} returning variant_id`
          : sql`update inventory set on_hand = on_hand - ${r.quantity}, updated_at = now()
                where variant_id = ${r.variantId} and on_hand - reserved >= ${r.quantity} returning variant_id`,
      );
      if (!updated.length) throw new Shortfall();
      await ex.execute(sql`update stock_reservations set status = 'committed', updated_at = now() where id = ${r.id}`);
      await ex.execute(sql`
        insert into inventory_movements (variant_id, delta_on_hand, delta_reserved, reason, order_id)
        values (${r.variantId}, ${-r.quantity}, ${active ? -r.quantity : 0}, 'sale', ${orderId})`);
    }
    await ex.execute(sql`release savepoint commit_sale`);
    return true;
  } catch (err) {
    if (!(err instanceof Shortfall)) throw err;
    await ex.execute(sql`rollback to savepoint commit_sale`);
    return false;
  }
}

class Shortfall extends Error {}

export type StockAdjustment = { set: number } | { add: number };
export type AdjustResult = { ok: true; onHand: number; delta: number } | { ok: false; reason: "not_found" | "below_reserved" | "negative" };

/**
 * A seller (or an import) changes the units on hand: `set` to a count, or `add` a
 * positive/negative amount. Refuses to drop below what unpaid orders already hold.
 * A change of zero writes nothing.
 */
export async function adjust(
  ex: Exec,
  variantId: string,
  change: StockAdjustment,
  reason: "adjust" | "import",
  note: string | null = null,
): Promise<AdjustResult> {
  const [row] = await rows<{ onHand: number; reserved: number }>(
    ex,
    sql`select on_hand as "onHand", reserved from inventory where variant_id = ${variantId} for update`,
  );
  if (!row) return { ok: false, reason: "not_found" };
  const next = "set" in change ? change.set : row.onHand + change.add;
  if (next < 0) return { ok: false, reason: "negative" };
  if (next < row.reserved) return { ok: false, reason: "below_reserved" };
  const delta = next - row.onHand;
  if (delta === 0) return { ok: true, onHand: next, delta: 0 };
  await ex.execute(sql`update inventory set on_hand = ${next}, updated_at = now() where variant_id = ${variantId}`);
  await ex.execute(
    sql`insert into inventory_movements (variant_id, delta_on_hand, reason, note) values (${variantId}, ${delta}, ${reason}, ${note})`,
  );
  return { ok: true, onHand: next, delta };
}

/**
 * Units come back on hand: a paid store part was cancelled, or returned goods the seller
 * accepted back into stock. One movement per line, tied to the order.
 */
export async function restock(ex: Exec, orderId: string, lines: StockLine[], reason: "cancel" | "return", note: string | null = null): Promise<number> {
  let units = 0;
  for (const l of sorted(lines)) {
    if (l.quantity <= 0) continue;
    const updated = await rows(
      ex,
      sql`update inventory set on_hand = on_hand + ${l.quantity}, updated_at = now() where variant_id = ${l.variantId} returning variant_id`,
    );
    if (!updated.length) continue; // the variant is gone; nothing to put back
    await ex.execute(
      sql`insert into inventory_movements (variant_id, delta_on_hand, reason, order_id, note) values (${l.variantId}, ${l.quantity}, ${reason}, ${orderId}, ${note})`,
    );
    units += l.quantity;
  }
  return units;
}
