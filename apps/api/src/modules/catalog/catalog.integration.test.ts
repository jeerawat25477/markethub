import { describe, expect, test } from "bun:test";
import type { HomeResponse, ProductDetail, SearchResponse, SuggestResponse } from "@repo/contracts";

/**
 * Runs only through `bun run test:integration`, which points DATABASE_URL at a
 * freshly migrated and seeded <db>_test database. Plain `bun test` skips it.
 */
const enabled = process.env.INTEGRATION_DB === "1";
const { app } = enabled ? await import("../../app") : { app: null };

async function get<T>(path: string): Promise<{ status: number; body: T }> {
  const res = await app!.handle(new Request(`http://test${path}`));
  return { status: res.status, body: (await res.json()) as T };
}
const search = (qs: string) => get<SearchResponse>(`/api/catalog/search?${qs}`);
const q = (s: string) => encodeURIComponent(s);

describe.skipIf(!enabled)("catalog API (seeded test database)", () => {
  test("Thai substring search finds words inside compounds", async () => {
    const { status, body } = await search(`q=${q("ยืด")}`);
    expect(status).toBe(200);
    expect(body.items.map((i) => i.slug).sort()).toEqual(["cotton-crew-tee", "fitpro-resistance-band"]);
  });

  test("relevance puts title matches before category-only matches", async () => {
    const { body } = await search(`q=${q("เสื้อ")}&pageSize=48`);
    const firstNonTitle = body.items.findIndex((i) => !i.title.includes("เสื้อ"));
    expect(firstNonTitle).toBeGreaterThan(0);
    expect(body.items.slice(firstNonTitle).every((i) => !i.title.includes("เสื้อ"))).toBe(true);
  });

  test("every term must match", async () => {
    // "หูฟัง" also matches the category name "หูฟังและลำโพง", so the Pulse speaker counts
    const both = await search(`q=${q("หูฟัง pulse")}`);
    expect(both.body.items.map((i) => i.slug).sort()).toEqual(["pulse-buds-anc", "pulse-mini-speaker", "pulse-over-ear", "wired-earphone"]);
    expect((await search(`q=${q("หูฟัง nova")}`)).body.total).toBe(0);
  });

  test("LIKE wildcards in the query are literal", async () => {
    const percent = await search(`q=${q("%")}`);
    expect(percent.body.items.every((i) => i.title.includes("%"))).toBe(true); // "Cotton 100%", "วิตามินซี 15%"
    expect(percent.body.total).toBe(2);
    expect((await search(`q=${q("_")}`)).body.total).toBe(0);
  });

  test("price filter and price sort use the effective (deal) price", async () => {
    const { body } = await search(`minPrice=50000&maxPrice=100000&sort=price_asc&pageSize=48`);
    const prices = body.items.map((i) => i.price.amount);
    expect(prices.length).toBe(body.total);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect(prices.every((p) => p >= 50000 && p <= 100000)).toBe(true);
    // The flash-deal speaker (normally 990 THB) is sold at its deal price in this range
    expect(body.items.find((i) => i.slug === "pulse-mini-speaker")?.dealEndsAt).not.toBeNull();
  });

  test("category includes sub-categories and returns its breadcrumb", async () => {
    const { body } = await search("category=electronics&pageSize=48");
    expect(body.total).toBe(12);
    expect(body.category?.slug).toBe("electronics");
    const child = await search("category=audio");
    expect(child.body.category?.parent?.slug).toBe("electronics");
    expect(child.body.total).toBe(4);
  });

  test("facets ignore their own filter so shoppers can widen a choice", async () => {
    const { body } = await search(`category=audio&brand=pulse-audio`);
    expect(body.facets.brands.map((b) => b.slug)).toEqual(["pulse-audio"]);
    const stores = await search(`category=fashion&store=siam-style`);
    expect(stores.body.facets.stores.length).toBeGreaterThan(1);
  });

  test("pagination: totals stay right past the last page", async () => {
    const p1 = await search("pageSize=10");
    const p2 = await search("pageSize=10&page=2");
    expect(p1.body.total).toBe(63);
    expect(new Set([...p1.body.items, ...p2.body.items].map((i) => i.id)).size).toBe(20);
    const past = await search("pageSize=10&page=99");
    expect(past.body).toMatchObject({ total: 63, items: [] });
  });

  test("in-stock filter drops sold-out products", async () => {
    const all = await search("category=bags");
    const inStock = await search("category=bags&inStock=true");
    expect(inStock.body.items.every((i) => i.inStock)).toBe(true);
    expect(inStock.body.total).toBeLessThanOrEqual(all.body.total);
  });

  test("invalid query values are rejected with 422", async () => {
    expect((await get("/api/catalog/search?sort=cheapest")).status).toBe(422);
    expect((await get("/api/catalog/search?pageSize=500")).status).toBe(422);
  });

  test("product detail: variants, stock, axes and breadcrumb", async () => {
    const { status, body } = await get<ProductDetail>("/api/catalog/products/nova-a5-smartphone");
    expect(status).toBe(200);
    expect(body.axes.map((a) => a.code)).toEqual(["color", "capacity"]);
    expect(body.breadcrumb.map((c) => c.slug)).toEqual(["electronics", "phones"]);
    const blue128 = body.variants.find((v) => v.options.color === "ฟ้า" && v.options.capacity === "128GB")!;
    expect(blue128).toMatchObject({ available: 4, lowStock: true, price: { amount: 599000, currency: "THB" } });
    expect(body.variants.find((v) => v.options.capacity === "256GB")!.price.amount).toBe(699000);
    expect(body.rating).toEqual({ average: 0, count: 0 });
  });

  test("hidden products are 404 everywhere", async () => {
    const { client } = await import("@repo/db");
    await client`update products set status = 'archived' where slug = 'wired-earphone'`;
    try {
      expect((await get("/api/catalog/products/wired-earphone")).status).toBe(404);
      expect((await search(`q=${q("หูฟังมีสาย")}`)).body.total).toBe(0);
      const suggest = await get<SuggestResponse>(`/api/catalog/suggest?q=${q("หูฟังมีสาย")}`);
      expect(suggest.body.products).toEqual([]);
    } finally {
      await client`update products set status = 'active' where slug = 'wired-earphone'`;
    }
  });

  test("home sections are filled and deals are running", async () => {
    const { body } = await get<HomeResponse>("/api/catalog/home");
    expect(body.banners.length).toBe(3);
    expect(body.flashDeals.length).toBe(5);
    expect(body.flashDeals.every((d) => d.compareAt && d.price.amount < d.compareAt.amount)).toBe(true);
    expect(body.featured.length).toBe(8);
  });

  test("products by ids keeps the requested order and ignores junk", async () => {
    const { body: tee } = await get<ProductDetail>("/api/catalog/products/cotton-crew-tee");
    const { body: phone } = await get<ProductDetail>("/api/catalog/products/nova-a5-smartphone");
    const { body } = await get<{ id: string }[]>(`/api/catalog/products?ids=${phone.id},not-a-uuid,${tee.id}`);
    expect(body.map((p) => p.id)).toEqual([phone.id, tee.id]);
  });
});
