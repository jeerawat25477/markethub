import { describe, expect, test } from "bun:test";
import { allocate, quoteOrder, shippingFee, vatIncluded } from ".";

describe("vatIncluded", () => {
  test("7/107 of the gross, rounded half-up", () => {
    expect(vatIncluded(10_700)).toBe(700);
    expect(vatIncluded(0)).toBe(0);
    expect(vatIncluded(19_900)).toBe(1_302); // 1301.87 → 1302
    expect(vatIncluded(1_000)).toBe(65); // 65.42 → 65
  });

  test("rejects floats and negatives", () => {
    expect(() => vatIncluded(10.5)).toThrow();
    expect(() => vatIncluded(-1)).toThrow();
  });
});

describe("allocate", () => {
  test("shares always add up exactly", () => {
    for (const [total, weights] of [
      [100, [1, 1, 1]],
      [1_302, [19_900, 4_000]],
      [7, [3, 3, 3, 3]],
      [0, [5, 5]],
    ] as [number, number[]][]) {
      const shares = allocate(total, weights);
      expect(shares.reduce((a, b) => a + b, 0)).toBe(total);
      expect(shares.every((s) => Number.isInteger(s) && s >= 0)).toBe(true);
    }
  });

  test("proportional with the remainder on the last item", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([33, 33, 34]);
    expect(allocate(10, [1, 0])).toEqual([10, 0]);
    expect(allocate(10, [0, 0])).toEqual([0, 10]);
    expect(allocate(10, [])).toEqual([]);
  });
});

describe("shippingFee", () => {
  const standard = { feeAmount: 4_000, freeThresholdAmount: 50_000 };
  test("free from the threshold, charged just below it", () => {
    expect(shippingFee(standard, 49_999)).toBe(4_000);
    expect(shippingFee(standard, 50_000)).toBe(0);
    expect(shippingFee({ feeAmount: 8_000, freeThresholdAmount: null }, 1_000_000)).toBe(8_000);
  });
});

describe("quoteOrder", () => {
  test("per store totals, shipping after discounts, VAT included", () => {
    const q = quoteOrder([
      {
        // 2 × ฿299 deal (was ฿399) = ฿598 after discount → below ฿500? no, above → free standard
        lines: [{ quantity: 2, unitAmount: 29_900, regularAmount: 39_900 }],
        shipping: { feeAmount: 4_000, freeThresholdAmount: 50_000 },
      },
      {
        lines: [
          { quantity: 1, unitAmount: 19_900, regularAmount: 19_900 },
          { quantity: 3, unitAmount: 5_000, regularAmount: 5_000 },
        ],
        shipping: { feeAmount: 8_000, freeThresholdAmount: null },
      },
    ]);
    const [a, b] = q.stores;
    expect(a).toMatchObject({ subtotal: 79_800, discount: 20_000, shipping: 0, total: 59_800, vat: vatIncluded(59_800) });
    expect(b).toMatchObject({ subtotal: 34_900, discount: 0, shipping: 8_000, total: 42_900, vat: vatIncluded(42_900) });
    expect(q).toMatchObject({ itemCount: 6, subtotal: 114_700, discount: 20_000, shipping: 8_000, total: 102_700 });
    expect(q.vat).toBe(a!.vat + b!.vat);
    expect(q.total).toBe(q.subtotal - q.discount + q.shipping);
    // line VAT shares never exceed the store VAT (rest belongs to shipping)
    const lineVat = b!.lines.reduce((s, l) => s + l.vat, 0);
    expect(lineVat).toBeLessThanOrEqual(b!.vat);
    expect(b!.lines[1]).toMatchObject({ lineTotal: 15_000, discount: 0 });
  });

  test("standard shipping is charged below the free threshold", () => {
    const q = quoteOrder([{ lines: [{ quantity: 1, unitAmount: 19_900, regularAmount: 19_900 }], shipping: { feeAmount: 4_000, freeThresholdAmount: 50_000 } }]);
    expect(q).toMatchObject({ shipping: 4_000, total: 23_900, vat: vatIncluded(23_900) });
  });
});
