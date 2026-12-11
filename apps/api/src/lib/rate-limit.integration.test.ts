import { describe, expect, test } from "bun:test";

/**
 * Redis rate limits on write routes (ADR-055). Runs only through `bun run test:integration`,
 * which gives each run its own RATE_LIMIT_PREFIX so counts never carry over.
 */
const enabled = process.env.INTEGRATION_DB === "1";
const { db, sql } = enabled ? { ...(await import("@repo/db")), ...(await import("drizzle-orm")) } : ({} as never);
const { Client, verifiedClient } = enabled ? await import("../testing/client") : ({} as typeof import("../testing/client"));
const { RATE_RULES, windowOf } = enabled ? await import("./rate-limit") : ({} as typeof import("./rate-limit"));

/** Waits out the end of a window so a burst never straddles two of them. */
async function freshWindow(windowSec: number) {
  const left = windowOf({ name: "", limit: 0, windowSec }, Date.now()).retryAfter;
  if (left < 20) await Bun.sleep(left * 1000 + 200);
}

async function anyVariant(): Promise<string> {
  const [row] = (await db.execute(sql`
    select pv.id from product_variants pv join products p on p.id = pv.product_id and p.status = 'active'
    join inventory i on i.variant_id = pv.id and i.on_hand - i.reserved >= 5 where pv.is_active order by pv.sku limit 1`)) as unknown as { id: string }[];
  return row!.id;
}

describe.skipIf(!enabled)("rate limits", () => {
  test("a guest over the cart limit gets 429 with Retry-After; another IP does not", async () => {
    const variantId = await anyVariant();
    await freshWindow(60);
    const guest = new Client();
    const add = (c: InstanceType<typeof Client>) => c.request("POST", "/api/cart/items", { variantId, quantity: 1 });
    const statuses: number[] = [];
    for (let i = 0; i < RATE_RULES.cart.limit; i++) statuses.push((await add(guest)).status);
    expect(statuses).not.toContain(429);
    const over = await add(guest);
    expect(over.status).toBe(429);
    expect(over.body).toEqual({ error: "rate_limited" });
    const wait = Number(over.headers.get("retry-after"));
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(60);
    expect((await add(new Client())).status).toBe(200);
  }, 60_000);

  test("signed-in callers count per account, even behind one IP", async () => {
    await freshWindow(60);
    const ip = "203.0.113.77";
    const { client: a } = await verifiedClient("rl-a", new Client(ip));
    const { client: b } = await verifiedClient("rl-b", new Client(ip));
    // Review posts with a valid body for an item never bought: 404, but each still counts
    const post = (c: InstanceType<typeof Client>) =>
      c.request("POST", "/api/reviews", { orderItemId: crypto.randomUUID(), rating: 5, body: "ใช้งานได้ดีตามที่บอกไว้" });
    for (let i = 0; i < RATE_RULES.feedback.limit; i++) expect((await post(a)).status).not.toBe(429);
    expect((await post(a)).status).toBe(429);
    expect((await post(b)).status).not.toBe(429);
  }, 60_000);
});
