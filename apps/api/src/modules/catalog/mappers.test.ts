import { describe, expect, test } from "bun:test";
import { toProductCard, toRating } from "./mappers";

const base = { priceAmount: 19900, compareAtAmount: null, currency: "THB", dealAmount: null, dealEndsAt: null };
const ends = "2026-12-12T00:00:00.000Z";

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
