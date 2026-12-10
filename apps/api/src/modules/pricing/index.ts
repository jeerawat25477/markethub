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
