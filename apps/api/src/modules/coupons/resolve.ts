/**
 * Store coupons as shoppers use them: which code a store has, and whether it can be used
 * now (systemPatterns.md § คูปอง). The money part (minimum spend, amount) is
 * `couponDiscount()` in ../pricing; holding a use when the order is placed is
 * `couponUses` in @repo/db.
 */
import { sql } from "drizzle-orm";
import { COUPON_CODE_PATTERN, type AppliedCouponDto, type CouponIssueReason, normalizeCouponCode } from "@repo/contracts";
import { type Executor, rows } from "../cart/queries";
import type { CouponRule } from "../pricing";

export type CouponRow = CouponRule & {
  id: string;
  storeId: string;
  code: string;
  isActive: boolean;
  startsAt: Date;
  endsAt: Date;
  usageLimit: number | null;
  usedCount: number;
  perUserLimit: number;
  /** This buyer's held or kept uses; 0 when no buyer is known. */
  mine: number;
};

/** A store's chosen code with the coupon (when it exists) and anything that stops it now. */
export type ResolvedCoupon = { code: string; coupon: CouponRow | null; issue: CouponIssueReason | null };

/** Problems with the code itself, apart from the money rules. */
export function codeIssue(c: CouponRow | null, now = new Date()): CouponIssueReason | null {
  if (!c) return "not_found";
  if (!c.isActive) return "inactive";
  if (now < new Date(c.startsAt)) return "not_started";
  if (now >= new Date(c.endsAt)) return "expired";
  if (c.usageLimit !== null && c.usedCount >= c.usageLimit) return "used_up";
  if (c.mine >= c.perUserLimit) return "per_user_limit";
  return null;
}

export const validCodeShape = (code: string) => new RegExp(COUPON_CODE_PATTERN).test(code);

/** Looks up the codes chosen per store. `userId` adds the per-buyer limit (checkout). */
export async function resolveCoupons(chosen: Record<string, string>, userId: string | null, ex: Executor): Promise<Map<string, ResolvedCoupon>> {
  const result = new Map<string, ResolvedCoupon>();
  const wanted = Object.entries(chosen).map(([storeId, code]) => [storeId, normalizeCouponCode(code)] as const);
  if (!wanted.length) return result;
  const found = await rows<CouponRow>(
    sql`select c.id, c.store_id as "storeId", c.code, c.kind, c.percent_off as "percentOff", c.amount_off as "amountOff",
          c.max_discount_amount as "maxDiscountAmount", c.min_spend_amount as "minSpendAmount", c.is_active as "isActive",
          c.starts_at as "startsAt", c.ends_at as "endsAt", c.usage_limit as "usageLimit", c.used_count as "usedCount",
          c.per_user_limit as "perUserLimit",
          ${userId === null ? sql`0` : sql`(select count(*) from coupon_redemptions r where r.coupon_id = c.id and r.user_id = ${userId} and r.status in ('reserved', 'redeemed'))`}::int as mine
        from coupons c
        join jsonb_each_text(${JSON.stringify(Object.fromEntries(wanted))}::jsonb) w(store_id, code) on c.store_id = w.store_id::uuid and c.code = w.code`,
    ex,
  );
  for (const [storeId, code] of wanted) {
    const coupon = found.find((c) => c.storeId === storeId) ?? null;
    result.set(storeId, { code, coupon, issue: codeIssue(coupon) });
  }
  return result;
}

/** The rule to price with, or null when the code cannot be used at all. */
export const ruleOf = (r: ResolvedCoupon | undefined): CouponRule | null => (r && !r.issue && r.coupon ? r.coupon : null);

const money = (amount: number) => ({ amount, currency: "THB" as const });

/** The coupon as the cart/checkout shows it, combining code issues with the store's quote. */
export function couponDto(
  r: ResolvedCoupon | undefined,
  priced: { coupon: number; couponIssue: { reason: "min_spend"; shortBy: number } | null },
): AppliedCouponDto | null {
  if (!r) return null;
  if (r.issue) return { code: r.code, discount: money(0), issue: { reason: r.issue, shortBy: null } };
  if (priced.couponIssue) return { code: r.code, discount: money(0), issue: { reason: "min_spend", shortBy: money(priced.couponIssue.shortBy) } };
  return { code: r.code, discount: money(priced.coupon), issue: null };
}

/** Issues that make a typed code pointless to keep (the shopper is told and nothing is saved). */
export const REJECTED_ON_ENTRY: CouponIssueReason[] = ["not_found", "inactive", "expired", "used_up", "per_user_limit"];

export class CouponRejected extends Error {
  constructor(readonly reason: CouponIssueReason) {
    super(reason);
  }
}

/** Checks a typed code for one store before saving it; returns the normalised code. */
export async function checkTypedCode(storeId: string, typed: string, userId: string | null, ex: Executor): Promise<string> {
  const code = normalizeCouponCode(typed);
  if (!validCodeShape(code)) throw new CouponRejected("not_found");
  const r = (await resolveCoupons({ [storeId]: code }, userId, ex)).get(storeId)!;
  if (r.issue && REJECTED_ON_ENTRY.includes(r.issue)) throw new CouponRejected(r.issue);
  return code;
}
