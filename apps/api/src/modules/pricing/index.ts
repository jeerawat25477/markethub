/**
 * All money maths for the shop lives here (systemPatterns.md § เงิน). Pure functions on
 * integer satang: no I/O, no floats, so every rule is unit tested.
 */
import { MAX_LINE_QUANTITY } from "@repo/db/schema";

export type Money = { amount: number; currency: "THB" };

export type PriceInput = {
  priceAmount: number;
  compareAtAmount: number | null;
  currency: string;
  dealAmount: number | null;
  dealEndsAt: Date | string | null;
};

/**
 * The price a buyer pays now. A running flash deal wins; the struck-through
 * price is then the variant's compare-at price if higher, else its normal price.
 * A deal at or above the normal price is ignored (bad data must not raise a price).
 */
export function effectivePrice(v: PriceInput): { price: Money; compareAt: Money | null; dealEndsAt: string | null } {
  const currency = "THB" as const;
  if (v.currency !== currency) throw new Error(`Unsupported currency ${v.currency}`);
  const dealApplies = v.dealAmount !== null && v.dealAmount < v.priceAmount && v.dealEndsAt !== null;
  if (dealApplies) {
    const was = Math.max(v.priceAmount, v.compareAtAmount ?? 0);
    return {
      price: { amount: v.dealAmount!, currency },
      compareAt: { amount: was, currency },
      dealEndsAt: new Date(v.dealEndsAt!).toISOString(),
    };
  }
  return {
    price: { amount: v.priceAmount, currency },
    compareAt: v.compareAtAmount !== null && v.compareAtAmount > v.priceAmount ? { amount: v.compareAtAmount, currency } : null,
    dealEndsAt: null,
  };
}

/** Most of one variant a cart line may hold, before stock is considered (DB check enforces it too). */
export { MAX_LINE_QUANTITY };

export type LineAvailability = "ok" | "insufficient" | "out_of_stock" | "unavailable";

/**
 * What a cart line can be bought as right now. `purchasable` is the quantity that
 * counts toward totals: the stored quantity, capped by stock; 0 when it cannot be sold.
 */
export function lineState(input: { quantity: number; available: number; isActive: boolean }): {
  availability: LineAvailability;
  maxQuantity: number;
  purchasable: number;
} {
  const maxQuantity = Math.max(0, Math.min(MAX_LINE_QUANTITY, input.available));
  if (!input.isActive) return { availability: "unavailable", maxQuantity: 0, purchasable: 0 };
  if (maxQuantity === 0) return { availability: "out_of_stock", maxQuantity: 0, purchasable: 0 };
  if (input.quantity > maxQuantity) return { availability: "insufficient", maxQuantity, purchasable: maxQuantity };
  return { availability: "ok", maxQuantity, purchasable: input.quantity };
}

/** Quantity after adding `adding` to `current`, never above the line cap or stock. */
export const cappedQuantity = (current: number, adding: number, available: number) =>
  Math.max(0, Math.min(current + adding, MAX_LINE_QUANTITY, available));

/**
 * Cart totals. `regularAmount` is the variant's own price, `unitAmount` what the buyer
 * pays now (lower during a flash deal); the gap is shown as the flash-deal discount.
 * Compare-at ("was") prices are display only and never count as a discount.
 */
export function cartSummary(lines: { purchasable: number; unitAmount: number; regularAmount: number }[]) {
  let itemCount = 0;
  let subtotal = 0;
  let discount = 0;
  for (const l of lines) {
    if (l.purchasable <= 0) continue;
    itemCount += l.purchasable;
    subtotal += l.regularAmount * l.purchasable;
    discount += Math.max(0, l.regularAmount - l.unitAmount) * l.purchasable;
  }
  const currency = "THB" as const;
  return {
    itemCount,
    subtotal: { amount: subtotal, currency },
    discount: { amount: discount, currency },
    total: { amount: subtotal - discount, currency },
  };
}

// ---- Checkout (Phase 4) ----------------------------------------------------
// Order of calculation (systemPatterns.md § เงิน): unit price × quantity → item
// discounts (flash deals) → store coupon (Phase 5B) → shipping per store →
// VAT 7% included in the price, shown separately.

/** VAT included in a gross amount at 7%: half-up of gross × 7 / 107, in integers. */
export function vatIncluded(gross: number): number {
  if (!Number.isSafeInteger(gross) || gross < 0) throw new Error(`Bad amount ${gross}`);
  // round-half-up(x / y) = floor((2x + y) / 2y)
  return Math.floor((2 * 7 * gross + 107) / (2 * 107));
}

/**
 * Split `total` across `weights` in proportion, each share rounded half-up and the
 * remainder given to the last item, so the shares always add up to `total` exactly.
 */
export function allocate(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const sum = weights.reduce((a, w) => a + w, 0);
  const shares = weights.map(() => 0);
  if (sum <= 0) {
    shares[shares.length - 1] = total;
    return shares;
  }
  let given = 0;
  for (let i = 0; i < weights.length - 1; i++) {
    shares[i] = Math.floor((2 * total * weights[i]! + sum) / (2 * sum));
    given += shares[i]!;
  }
  shares[shares.length - 1] = total - given;
  return shares;
}

export type ShippingRule = { feeAmount: number; freeThresholdAmount: number | null };

/** Shipping for one store: free once the store's items (after discounts) reach the threshold. */
export const shippingFee = (rule: ShippingRule, itemsAmount: number) =>
  rule.freeThresholdAmount !== null && itemsAmount >= rule.freeThresholdAmount ? 0 : rule.feeAmount;

/** A store coupon as the money maths needs it (Phase 5B). */
export type CouponRule = {
  kind: "percent" | "amount";
  percentOff: number | null;
  amountOff: number | null;
  maxDiscountAmount: number | null;
  minSpendAmount: number;
};

export type CouponResult = { amount: number } | { reason: "min_spend"; shortBy: number };

/**
 * What a store coupon takes off the store's items (after item discounts). Percent is
 * rounded half-up, then capped; the result never exceeds the items amount.
 */
export function couponDiscount(rule: CouponRule, itemsAmount: number): CouponResult {
  if (itemsAmount <= 0) return { amount: 0 };
  if (itemsAmount < rule.minSpendAmount) return { reason: "min_spend", shortBy: rule.minSpendAmount - itemsAmount };
  let amount =
    rule.kind === "percent"
      ? Math.floor((2 * itemsAmount * (rule.percentOff ?? 0) + 100) / 200)
      : (rule.amountOff ?? 0);
  if (rule.kind === "percent" && rule.maxDiscountAmount !== null) amount = Math.min(amount, rule.maxDiscountAmount);
  return { amount: Math.max(0, Math.min(amount, itemsAmount)) };
}

export type QuoteLine = { quantity: number; unitAmount: number; regularAmount: number };
export type QuoteGroup<L extends QuoteLine = QuoteLine> = { lines: L[]; shipping: ShippingRule; coupon?: CouponRule | null };

/**
 * Money for an order: per line, per store (seller order) and in total. Order of
 * calculation: items → item discounts → store coupon → shipping (free threshold on the
 * amount after the coupon) → VAT included. The coupon is spread over the lines by
 * amount; VAT is worked out per store on its total and spread over what each line and
 * the shipping actually cost. The order's VAT is the sum of the stores' VAT.
 */
export function quoteOrder<L extends QuoteLine>(groups: QuoteGroup<L>[]) {
  const stores = groups.map((g) => {
    const lines = g.lines.map((l) => ({
      ...l,
      lineTotal: l.unitAmount * l.quantity,
      discount: Math.max(0, l.regularAmount - l.unitAmount) * l.quantity,
    }));
    const subtotal = lines.reduce((a, l) => a + l.regularAmount * l.quantity, 0);
    const itemDiscount = lines.reduce((a, l) => a + l.discount, 0);
    const items = subtotal - itemDiscount;
    const couponResult = g.coupon ? couponDiscount(g.coupon, items) : { amount: 0 };
    const coupon = "amount" in couponResult ? couponResult.amount : 0;
    const couponShares = allocate(coupon, lines.map((l) => l.lineTotal));
    const shipping = shippingFee(g.shipping, items - coupon);
    const total = items - coupon + shipping;
    const vat = vatIncluded(total);
    const vatShares = allocate(vat, [...lines.map((l, i) => l.lineTotal - couponShares[i]!), shipping]);
    return {
      lines: lines.map((l, i) => ({ ...l, coupon: couponShares[i]!, vat: vatShares[i]! })),
      subtotal,
      discount: itemDiscount + coupon,
      coupon,
      /** Why the store's coupon gives nothing right now; null when it applies or there is none. */
      couponIssue: "reason" in couponResult ? couponResult : null,
      shipping,
      vat,
      total,
    };
  });
  const sum = (k: "subtotal" | "discount" | "coupon" | "shipping" | "vat" | "total") => stores.reduce((a, s) => a + s[k], 0);
  return {
    stores,
    itemCount: stores.reduce((a, s) => a + s.lines.reduce((b, l) => b + l.quantity, 0), 0),
    subtotal: sum("subtotal"),
    discount: sum("discount"),
    coupon: sum("coupon"),
    shipping: sum("shipping"),
    vat: sum("vat"),
    total: sum("total"),
  };
}

// ---------- After the sale (Phase 6, ADR-040) ----------

/** Half-up of amount × num / den, in integers. */
const ratio = (amount: number, num: number, den: number) => (den <= 0 ? 0 : Math.floor((2 * amount * num + den) / (2 * den)));

/** The platform fee on a store's items after item discounts and the coupon (shipping is not charged). */
export const commission = (itemsAfterDiscounts: number, bps: number) => ratio(itemsAfterDiscounts, bps, 10_000);

/** What a line was paid: its total after item discounts, less its share of the coupon. */
export const linePaid = (line: { lineTotalAmount: number; couponAmount: number }) => line.lineTotalAmount - line.couponAmount;

/**
 * Money back for returning some units of a line. Each unit is worth paid/quantity (half-up);
 * the last units returned get whatever is left, so returning the whole line, in one go or
 * bit by bit, gives back exactly what was paid.
 */
export function returnLineAmount(
  line: { lineTotalAmount: number; couponAmount: number; quantity: number },
  returning: number,
  already: { quantity: number; amount: number } = { quantity: 0, amount: 0 },
): number {
  if (returning <= 0) return 0;
  const paid = linePaid(line);
  if (already.quantity + returning >= line.quantity) return paid - already.amount;
  return Math.min(ratio(paid, returning, line.quantity), paid - already.amount);
}

/**
 * The fee given back with a refund of item money: the same share of the fee as the share
 * of the store's items refunded, never more than is left; refunding all the items gives
 * back the rest of the fee.
 */
export function commissionReversal(
  order: { commissionAmount: number; itemsAfterDiscounts: number },
  refundedItems: number,
  already: { items: number; commission: number } = { items: 0, commission: 0 },
): number {
  const left = order.commissionAmount - already.commission;
  if (left <= 0 || refundedItems <= 0) return 0;
  if (already.items + refundedItems >= order.itemsAfterDiscounts) return left;
  return Math.min(ratio(order.commissionAmount, refundedItems, order.itemsAfterDiscounts), left);
}
