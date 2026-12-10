import { describe, expect, test } from "bun:test";
import { DEFAULT_PAGE_SIZE, parseSearchFilters } from "./filters";

describe("parseSearchFilters", () => {
  test("defaults: no query sorts by best sellers, first page", () => {
    expect(parseSearchFilters({})).toEqual({
      terms: [],
      q: "",
      category: null,
      brands: [],
      stores: [],
      minPrice: null,
      maxPrice: null,
      rating: null,
      inStock: false,
      sort: "best_selling",
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
    });
  });

  test("a query defaults to relevance and splits into lower-case terms", () => {
    const f = parseSearchFilters({ q: "  เสื้อ   Cotton " });
    expect(f.terms).toEqual(["เสื้อ", "cotton"]);
    expect(f.q).toBe("เสื้อ cotton");
    expect(f.sort).toBe("relevance");
  });

  test("lists drop junk and duplicates", () => {
    const f = parseSearchFilters({ brand: "Pulse-Audio, pulse-audio,,'; drop table,lumi-skin" });
    expect(f.brands).toEqual(["pulse-audio", "lumi-skin"]);
  });

  test("swaps a reversed price range", () => {
    const f = parseSearchFilters({ minPrice: 50000, maxPrice: 10000 });
    expect([f.minPrice, f.maxPrice]).toEqual([10000, 50000]);
  });

  test("keeps an explicit sort", () => {
    expect(parseSearchFilters({ q: "หูฟัง", sort: "price_asc" }).sort).toBe("price_asc");
  });
});
