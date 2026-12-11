/** Small helpers shared by the admin modules. */
import { type SQL, sql } from "drizzle-orm";
import { escapeLike } from "@repo/db";
import type { Actor } from "../../lib/audit";
import { type Executor, rows } from "../cart/queries";

export const PAGE_SIZE = 25;
export const money = (amount: number) => ({ amount, currency: "THB" as const });
export const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);
export const adminActor = (userId: string): Actor => ({ type: "user", id: userId });

/** `%term%` for ILIKE, or null when the search box is empty. */
export function like(q: string | undefined) {
  const term = q?.trim();
  return term ? `%${escapeLike(term)}%` : null;
}

/** Counts `from … where …`, clamps the page and returns the offset to use. */
export async function paginate(fromWhere: SQL, page: number | undefined, ex?: Executor, size = PAGE_SIZE) {
  const [c] = await rows<{ n: number }>(sql`select count(*)::int as n ${fromWhere}`, ex);
  const total = c!.n;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, Math.floor(page ?? 1)), pageCount);
  return { total, pageCount, page: current, offset: (current - 1) * size, limit: size };
}
