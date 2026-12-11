/**
 * Coupon uses follow the order's life (systemPatterns.md § คูปอง): held when the order
 * is placed, kept once it is paid, given back when it is cancelled. Every function runs
 * inside the caller's transaction; `used_count` only changes through conditional updates,
 * so a limited coupon can never be used more times than allowed, whatever the timing.
 */
import { type SQL, sql } from "drizzle-orm";

type Exec = { execute(query: SQL): PromiseLike<unknown> };
const rows = async <T>(ex: Exec, query: SQL) => (await ex.execute(query)) as unknown as T[];

export type CouponHold = { couponId: string; sellerOrderId: string; amount: number };
export type HoldResult = "ok" | "unavailable" | "per_user_limit";

/**
 * Holds one use of each coupon for a just-placed order. On anything but "ok" the caller
 * must roll back: earlier holds of this call are not undone here.
 */
export async function hold(ex: Exec, orderId: string, userId: string, holds: CouponHold[]): Promise<HoldResult> {
  // Same lock order everywhere (by coupon id) so two orders cannot deadlock
  for (const h of [...holds].sort((a, b) => (a.couponId < b.couponId ? -1 : 1))) {
    const [coupon] = await rows<{ perUserLimit: number }>(
      ex,
      sql`update coupons set used_count = used_count + 1, updated_at = now()
          where id = ${h.couponId} and is_active and now() >= starts_at and now() < ends_at
            and (usage_limit is null or used_count < usage_limit)
          returning per_user_limit as "perUserLimit"`,
    );
    if (!coupon) return "unavailable";
    // The row lock taken above serialises this count per coupon
    const [mine] = await rows<{ n: number }>(
      ex,
      sql`select count(*)::int as n from coupon_redemptions
          where coupon_id = ${h.couponId} and user_id = ${userId} and status in ('reserved', 'redeemed')`,
    );
    if (mine!.n >= coupon.perUserLimit) return "per_user_limit";
    await ex.execute(
      sql`insert into coupon_redemptions (coupon_id, user_id, order_id, seller_order_id, amount)
          values (${h.couponId}, ${userId}, ${orderId}, ${h.sellerOrderId}, ${h.amount})`,
    );
  }
  return "ok";
}

/** The order is paid: its held uses become permanent. */
export async function redeem(ex: Exec, orderId: string): Promise<number> {
  const done = await rows(
    ex,
    sql`update coupon_redemptions set status = 'redeemed', updated_at = now()
        where order_id = ${orderId} and status = 'reserved' returning id`,
  );
  return done.length;
}

/** The order is cancelled: its held uses go back to their coupons. Safe to call twice. */
export async function release(ex: Exec, orderId: string): Promise<number> {
  const freed = await rows<{ couponId: string }>(
    ex,
    sql`update coupon_redemptions set status = 'released', updated_at = now()
        where order_id = ${orderId} and status = 'reserved' returning coupon_id as "couponId"`,
  );
  for (const f of [...freed].sort((a, b) => (a.couponId < b.couponId ? -1 : 1))) {
    await ex.execute(sql`update coupons set used_count = used_count - 1, updated_at = now() where id = ${f.couponId} and used_count > 0`);
  }
  return freed.length;
}

/** A paid store part was cancelled: its coupon use (held or kept) is given back. */
export async function releaseSellerOrder(ex: Exec, sellerOrderId: string): Promise<boolean> {
  const [freed] = await rows<{ couponId: string }>(
    ex,
    sql`update coupon_redemptions set status = 'released', updated_at = now()
        where seller_order_id = ${sellerOrderId} and status in ('reserved', 'redeemed') returning coupon_id as "couponId"`,
  );
  if (!freed) return false;
  await ex.execute(sql`update coupons set used_count = used_count - 1, updated_at = now() where id = ${freed.couponId} and used_count > 0`);
  return true;
}
