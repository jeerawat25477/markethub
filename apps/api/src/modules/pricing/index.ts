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
// discounts (flash deals) → [store/order coupons, Phase 5] → shipping per store →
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

export type QuoteLine = { quantity: number; unitAmount: number; regularAmount: number };
export type QuoteGroup<L extends QuoteLine = QuoteLine> = { lines: L[]; shipping: ShippingRule };

/**
 * Money for an order: per line, per store (seller order) and in total. VAT is worked
 * out per store on its total (items + shipping) and spread over the lines and the
 * shipping by amount; the order's VAT is the sum of the stores' VAT.
 */
export function quoteOrder<L extends QuoteLine>(groups: QuoteGroup<L>[]) {
  const stores = groups.map((g) => {
    const lines = g.lines.map((l) => ({
      ...l,
      lineTotal: l.unitAmount * l.quantity,
      discount: Math.max(0, l.regularAmount - l.unitAmount) * l.quantity,
    }));
    const subtotal = lines.reduce((a, l) => a + l.regularAmount * l.quantity, 0);
    const discount = lines.reduce((a, l) => a + l.discount, 0);
    const items = subtotal - discount;
    const shipping = shippingFee(g.shipping, items);
    const total = items + shipping;
    const vat = vatIncluded(total);
    const vatShares = allocate(vat, [...lines.map((l) => l.lineTotal), shipping]);
    return {
      lines: lines.map((l, i) => ({ ...l, vat: vatShares[i]! })),
      subtotal,
      discount,
      shipping,
      vat,
      total,
    };
  });
  const sum = (k: "subtotal" | "discount" | "shipping" | "vat" | "total") => stores.reduce((a, s) => a + s[k], 0);
  return {
    stores,
    itemCount: stores.reduce((a, s) => a + s.lines.reduce((b, l) => b + l.quantity, 0), 0),
    subtotal: sum("subtotal"),
    discount: sum("discount"),
    shipping: sum("shipping"),
    vat: sum("vat"),
    total: sum("total"),
  };
}
