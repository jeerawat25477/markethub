import { describe, expect, test } from "bun:test";
import { type CouponRule, couponDiscount, quoteOrder } from ".";

const percent = (pct: number, cap: number | null = null, min = 0): CouponRule => ({
  kind: "percent", percentOff: pct, amountOff: null, maxDiscountAmount: cap, minSpendAmount: min,
});
const baht = (amount: number, min = 0): CouponRule => ({
  kind: "amount", percentOff: null, amountOff: amount, maxDiscountAmount: null, minSpendAmount: min,
});

describe("couponDiscount", () => {
  test("percent is rounded half-up, then capped", () => {
    expect(couponDiscount(percent(10), 12_345)).toEqual({ amount: 1_235 }); // 1234.5 → 1235
    expect(couponDiscount(percent(10), 12_344)).toEqual({ amount: 1_234 });
    expect(couponDiscount(percent(10, 1_000), 50_000)).toEqual({ amount: 1_000 });
  });

  test("minimum spend is on the items after item discounts, inclusive", () => {
    expect(couponDiscount(baht(5_000, 30_000), 30_000)).toEqual({ amount: 5_000 });
    expect(couponDiscount(baht(5_000, 30_000), 29_999)).toEqual({ reason: "min_spend", shortBy: 1 });
  });

  test("never takes more than the items cost, and nothing from an empty store", () => {
    expect(couponDiscount(baht(10_000), 4_000)).toEqual({ amount: 4_000 });
    expect(couponDiscount(baht(10_000), 0)).toEqual({ amount: 0 });
  });
});

describe("quoteOrder with a store coupon", () => {
  const rule = { feeAmount: 4_000, freeThresholdAmount: 50_000 };
  const lines = [
    { quantity: 2, unitAmount: 19_900, regularAmount: 25_000 }, // deal: 10,200 off
    { quantity: 1, unitAmount: 12_345, regularAmount: 12_345 },
  ];

  test("coupon comes after item discounts and before shipping", () => {
    const q = quoteOrder([{ lines, shipping: rule, coupon: percent(10) }]);
    const s = q.stores[0]!;
    const items = 2 * 19_900 + 12_345; // 52,145
    expect(s.coupon).toBe(5_215); // 5214.5 → 5215
    expect(s.discount).toBe(10_200 + 5_215);
    // 52,145 − 5,215 = 46,930 is under the 50,000 free-shipping threshold, so shipping is charged
    expect(s.shipping).toBe(4_000);
    expect(s.total).toBe(items - 5_215 + 4_000);
    expect(s.total).toBe(s.subtotal - s.discount + s.shipping);
  });

  test("coupon shares and VAT shares add up to the satang", () => {
    const q = quoteOrder([{ lines, shipping: rule, coupon: baht(777) }]);
    const s = q.stores[0]!;
    expect(s.lines.reduce((a, l) => a + l.coupon, 0)).toBe(777);
    expect(s.lines.reduce((a, l) => a + l.vat, 0)).toBeLessThanOrEqual(s.vat);
    expect(s.lines.every((l) => l.coupon <= l.lineTotal)).toBe(true);
    expect(q.coupon).toBe(777);
    expect(q.discount).toBe(10_200 + 777);
  });

  test("a coupon whose minimum is not met gives nothing and says why", () => {
    const q = quoteOrder([{ lines, shipping: rule, coupon: baht(5_000, 60_000) }]);
    expect(q.stores[0]!.coupon).toBe(0);
    expect(q.stores[0]!.couponIssue).toEqual({ reason: "min_spend", shortBy: 60_000 - 52_145 });
  });

  test("without a coupon the numbers are unchanged", () => {
    const a = quoteOrder([{ lines, shipping: rule }]);
    const b = quoteOrder([{ lines, shipping: rule, coupon: null }]);
    expect(a).toEqual(b);
    expect(a.coupon).toBe(0);
    expect(a.stores[0]!.shipping).toBe(0); // 52,145 ≥ 50,000
  });
});
