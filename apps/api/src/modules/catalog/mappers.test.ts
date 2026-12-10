import { describe, expect, test } from "bun:test";
import { effectivePrice, toProductCard, toRating } from "./mappers";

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

describe("cards", () => {
  test("rating is zero until there are reviews", () => {
    expect(toRating(450, 0)).toEqual({ average: 0, count: 0 });
    expect(toRating(425, 8)).toEqual({ average: 4.25, count: 8 });
  });

  test("maps a row with image URL and stock flag", () => {
    const card = toProductCard(
      {
        ...base,
        id: "p1", slug: "tee", title: "เสื้อยืด", imageKey: "public/catalog/tee.svg", imageAlt: null,
        ratingAvg: 0, ratingCount: 0, soldCount: 0, available: 0, storeSlug: "s", storeName: "ร้าน",
      },
      (k) => `https://cdn.test/${k}`,
    );
    expect(card.image).toEqual({ url: "https://cdn.test/public/catalog/tee.svg", alt: "เสื้อยืด" });
    expect(card.inStock).toBe(false);
  });
});
