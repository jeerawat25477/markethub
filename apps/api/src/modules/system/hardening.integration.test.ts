import { describe, expect, test } from "bun:test";
import type { SitemapResponse } from "@repo/contracts";

/**
 * Phase 8 hardening: response headers, the sitemap data, liveness, and migrations that are
 * safe to run twice. Runs only through `bun run test:integration`.
 */
const enabled = process.env.INTEGRATION_DB === "1";
const { db, sql } = enabled ? { ...(await import("@repo/db")), ...(await import("drizzle-orm")) } : ({} as never);
const { Client, verifiedClient } = enabled ? await import("../../testing/client") : ({} as typeof import("../../testing/client"));
const { runMigrations } = enabled ? await import("../../ops/migrate") : ({} as typeof import("../../ops/migrate"));

describe.skipIf(!enabled)("hardening", () => {
  test("every API response says nosniff; signed-in data is never cached", async () => {
    const guest = new Client();
    for (const path of ["/api/health/live", "/api/catalog/categories", "/api/cart"]) {
      expect((await guest.request("GET", path)).headers.get("x-content-type-options")).toBe("nosniff");
    }
    expect((await guest.request("GET", "/api/cart")).headers.get("cache-control")).toBe("private, no-store");
    const { client } = await verifiedClient("hard");
    const orders = await client.request("GET", "/api/orders");
    expect(orders.status).toBe(200);
    expect(orders.headers.get("cache-control")).toBe("private, no-store");
  });

  test("the sitemap lists on-sale products and their categories only", async () => {
    const res = await new Client().request("GET", "/api/catalog/sitemap");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
    const body = res.body as SitemapResponse;
    const [counts] = (await db.execute(sql`
      select count(*) filter (where p.status = 'active' and p.deleted_at is null and s.status = 'active')::int as listed,
             count(*) filter (where not (p.status = 'active' and p.deleted_at is null and s.status = 'active'))::int as hidden
      from products p join stores s on s.id = p.store_id`)) as unknown as { listed: number; hidden: number }[];
    expect(body.products.length).toBe(counts!.listed);
    const hidden = (await db.execute(sql`
      select p.slug from products p join stores s on s.id = p.store_id
      where not (p.status = 'active' and p.deleted_at is null and s.status = 'active')`)) as unknown as { slug: string }[];
    const listed = new Set(body.products.map((p) => p.slug));
    expect(hidden.filter((h) => listed.has(h.slug))).toEqual([]);
    expect(body.categories.length).toBeGreaterThan(0);
    for (const e of [...body.products, ...body.categories]) expect(e.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  });

  test("migrations run again without changing anything", async () => {
    const url = process.env.DATABASE_URL!;
    const first = await runMigrations(url, "packages/db/drizzle");
    const second = await runMigrations(url, "packages/db/drizzle");
    expect(second.last).toBe(first.last);
  });
});
