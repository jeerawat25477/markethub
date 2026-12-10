import { describe, expect, test } from "bun:test";
import { discountPercent, listingHref, readListingParams, toApiQuery } from "./catalog";

describe("listing params", () => {
  test("reads known keys and ignores the rest", () => {
    expect(readListingParams({ q: " เสื้อ ", page: ["2", "3"], utm: "x", brand: "" })).toEqual({ q: "เสื้อ", page: "2" });
  });

  test("converts baht to satang and drops junk", () => {
    const qs = new URLSearchParams(toApiQuery({ q: "เสื้อ", min: "100", max: "abc", stock: "1", sort: "nope", rating: "9" }));
    expect(Object.fromEntries(qs)).toEqual({ q: "เสื้อ", minPrice: "10000", inStock: "true", pageSize: "24" });
  });

  test("changing a filter resets the page; paging keeps filters", () => {
    const cur = { q: "หูฟัง", page: "3", sort: "price_asc" };
    expect(listingHref("/search", cur, { brand: "pulse-audio" })).toBe(
      "/search?q=%E0%B8%AB%E0%B8%B9%E0%B8%9F%E0%B8%B1%E0%B8%87&brand=pulse-audio&sort=price_asc",
    );
    expect(listingHref("/search", cur, { page: "4" })).toContain("page=4");
    expect(listingHref("/c/audio", {}, { sort: null })).toBe("/c/audio");
  });

  test("discount is rounded down", () => {
    expect(discountPercent(19900, 29000)).toBe(31);
    expect(discountPercent(100, 100)).toBe(0);
  });
});
