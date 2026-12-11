/** Moves store parts past the return window from "pending" to "available" (worker cron, hourly). */
import { db, ledger } from "@repo/db";
import { RETURN_WINDOW_DAYS } from "@repo/contracts";
import { type SQL, sql } from "drizzle-orm";
import { rows } from "../cart/queries";

const BATCH = 200;

const DUE = (so: SQL) => sql`${so}.released_at is null and ${so}.delivered_at is not null
  and ${so}.delivered_at + make_interval(days => ${RETURN_WINDOW_DAYS}) <= now()
  and not exists (select 1 from returns r where r.seller_order_id = ${so}.id and r.status in ('requested', 'approved', 'shipped_back', 'received'))`;

export async function releaseDue(): Promise<number> {
  const due = await rows<{ id: string }>(sql`select so.id from seller_orders so where ${DUE(sql`so`)} order by so.delivered_at limit ${BATCH}`);
  let n = 0;
  for (const { id } of due) {
    // One transaction per part; checked again under the row lock, so a return asked for meanwhile wins
    const done = await db.transaction(async (tx) => {
      const [still] = await rows(sql`select so.id from seller_orders so where so.id = ${id} and ${DUE(sql`so`)} for update of so`, tx);
      return still ? ledger.release(tx, id) : false;
    });
    if (done) n++;
  }
  return n;
}
