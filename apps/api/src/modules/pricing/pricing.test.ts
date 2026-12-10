import { describe, expect, test } from "bun:test";
import { MAX_CART_LINE_QUANTITY } from "@repo/contracts";
import { cappedQuantity, cartSummary, effectivePrice, lineState, MAX_LINE_QUANTITY } from ".";

const base = { priceAmount: 19900, compareAtAmount: null, currency: "THB", dealAmount: null, dealEndsAt: null };
const ends = "2026-12-12T00:00:00.000Z";

describe("effectivePrice", () => {
  test("plain price has no struck-through price", () => {
    expect(effectivePrice(base)).toEqual({ price: { amount: 19900, currency: "THB" }, compareAt: null, dealEndsAt: null });
  });

  test("compare-at shows only when above the price", () => {
    expect(effectivePrice({ ...base, compareAtAmount: 29000 }).compareAt).toEqual({ amount: 29000, currency: "THB" });
    expect(effectivePrice({ ...base, compareAtAmount: 19900 }).compareAt).toBeNull();
  });

  test("a running deal wins and strikes through the higher of price and compare-at", () => {
    expect(effectivePrice({ ...base, compareAtAmount: 29000, dealAmount: 14900, dealEndsAt: ends })).toEqual({
      price: { amount: 14900, currency: "THB" },
      compareAt: { amount: 29000, currency: "THB" },
      dealEndsAt: ends,
    });
    expect(effectivePrice({ ...base, dealAmount: 14900, dealEndsAt: new Date(ends) }).compareAt?.amount).toBe(19900);
  });

  test("ignores a deal that would not lower the price", () => {
    expect(effectivePrice({ ...base, dealAmount: 25000, dealEndsAt: ends }).price.amount).toBe(19900);
  });

  test("rejects unknown currencies", () => {
    expect(() => effectivePrice({ ...base, currency: "USD" })).toThrow(/currency/);
  });
});

describe("lineState", () => {
  test("caps at 10 even with plenty of stock", () => {
    expect(lineState({ quantity: 3, available: 500, isActive: true })).toEqual({ availability: "ok", maxQuantity: MAX_LINE_QUANTITY, purchasable: 3 });
  });

  test("less stock than the line holds counts only what is left", () => {
    expect(lineState({ quantity: 5, available: 2, isActive: true })).toEqual({ availability: "insufficient", maxQuantity: 2, purchasable: 2 });
  });

  test("sold out and withdrawn lines count nothing", () => {
    expect(lineState({ quantity: 1, available: 0, isActive: true }).availability).toBe("out_of_stock");
    expect(lineState({ quantity: 1, available: -3, isActive: true }).purchasable).toBe(0);
    expect(lineState({ quantity: 1, available: 9, isActive: false })).toEqual({ availability: "unavailable", maxQuantity: 0, purchasable: 0 });
  });
});

test("cappedQuantity adds up to the cap and the stock", () => {
  expect(cappedQuantity(2, 3, 50)).toBe(5);
  expect(cappedQuantity(8, 5, 50)).toBe(10);
  expect(cappedQuantity(1, 5, 4)).toBe(4);
  expect(cappedQuantity(0, 1, 0)).toBe(0);
});

describe("cartSummary", () => {
  test("flash-deal savings show as the discount; sold-out lines are left out", () => {
    const summary = cartSummary([
      { purchasable: 2, unitAmount: 14900, regularAmount: 19900 }, // deal
      { purchasable: 1, unitAmount: 129900, regularAmount: 129900 },
      { purchasable: 0, unitAmount: 5000, regularAmount: 5000 },
    ]);
    expect(summary).toEqual({
      itemCount: 3,
      subtotal: { amount: 2 * 19900 + 129900, currency: "THB" },
      discount: { amount: 2 * 5000, currency: "THB" },
      total: { amount: 2 * 14900 + 129900, currency: "THB" },
    });
  });

  test("an empty cart is all zeros", () => {
    expect(cartSummary([]).total.amount).toBe(0);
  });
});

test("the web and the database agree on the line cap", () => {
  expect(MAX_CART_LINE_QUANTITY).toBe(MAX_LINE_QUANTITY);
});
