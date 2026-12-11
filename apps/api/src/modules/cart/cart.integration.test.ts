import { describe, expect, test } from "bun:test";
import type { AddToCartResponse, CartDto, CartLine } from "@repo/contracts";

/**
 * Guest and member carts, merge on sign-in, and the wishlist. Runs only through
 * `bun run test:integration` (fresh, seeded <db>_test database); `bun test` skips it.
 * Tests that change catalog data (price, stock) put it back afterwards.
 */
const enabled = process.env.INTEGRATION_DB === "1";
const { db, sql } = enabled ? { ...(await import("@repo/db")), ...(await import("drizzle-orm")) } : ({} as never);
const { hashGuestToken } = await import("./token");
const { Client, PASSWORD, verifiedClient } = enabled ? await import("../../testing/client") : ({} as typeof import("../../testing/client"));
type Client = InstanceType<typeof Client>;

const rows = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)) as unknown as T[];

/** Distinct sellable variants with plenty of stock and no running flash deal. */
async function plainVariants(n: number, minStock = 20): Promise<string[]> {
  const found = await rows<{ id: string }>(sql`
    select pv.id from product_variants pv
    join products p on p.id = pv.product_id and p.status = 'active' and p.deleted_at is null
    join stores s on s.id = p.store_id and s.status = 'active'
    join inventory i on i.variant_id = pv.id and i.on_hand - i.reserved >= ${minStock}
    where pv.is_active and not exists (select 1 from flash_deals f where f.variant_id = pv.id and f.starts_at <= now() and f.ends_at > now())
    order by pv.sku limit ${n}`);
  if (found.length < n) throw new Error("seed has too few plain variants");
  return found.map((r) => r.id);
}

/** Runs `body` with a changed row and always restores it. */
async function withChange(change: ReturnType<typeof sql>, restore: ReturnType<typeof sql>, body: () => Promise<void>) {
  await db.execute(change);
  try {
    await body();
  } finally {
    await db.execute(restore);
  }
}

const add = (c: Client, variantId: string, quantity = 1) => c.request("POST", "/api/cart/items", { variantId, quantity });
const cart = async (c: Client) => (await c.request("GET", "/api/cart")).body as CartDto;
const lines = (dto: CartDto): CartLine[] => dto.groups.flatMap((g) => g.lines);
const lineOf = async (c: Client, variantId: string) => lines(await cart(c)).find((l) => l.variantId === variantId)!;
const cartRowCount = async (userId: string) =>
  (await rows<{ n: number }>(sql`select count(*)::int as n from cart_items ci join carts c on c.id = ci.cart_id where c.user_id = ${userId}`))[0]!.n;

describe.skipIf(!enabled)("guest cart", () => {
  test("the first add sets an httpOnly cookie; adding again raises the quantity", async () => {
    const [v] = await plainVariants(1);
    const guest = new Client();
    const first = await add(guest, v!, 2);
    expect(first.status).toBe(200);
    const cookie = first.headers.getSetCookie().find((c) => c.startsWith("mh.cart="))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(first.headers.get("cache-control")).toBe("private, no-store");

    const second = (await add(guest, v!, 3)).body as AddToCartResponse;
    expect(second).toMatchObject({ quantity: 5, added: 3, capped: false });
    expect(lines(second.cart)).toHaveLength(1);
    expect((await guest.request("GET", "/api/cart/count")).body).toEqual({ count: 5 });
  });

  test("concurrent adds keep one line and stop at 10", async () => {
    const [v] = await plainVariants(1);
    const guest = new Client();
    await add(guest, v!); // creates the cart and cookie first
    const results = await Promise.all(Array.from({ length: 12 }, () => add(guest, v!)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    const line = await lineOf(guest, v!);
    expect(line.quantity).toBe(10);
    expect(lines(await cart(guest))).toHaveLength(1);
    const full = (await add(guest, v!, 1)).body as AddToCartResponse;
    expect(full).toMatchObject({ added: 0, capped: true, quantity: 10 });
  });

  test("a guest without a cookie, or with a forged one, sees an empty cart", async () => {
    expect((await new Client().request("GET", "/api/cart")).body.groups).toEqual([]);
    const forged = new Client();
    forged.cookies.set("mh.cart", "A".repeat(43));
    expect((await forged.request("GET", "/api/cart/count")).body).toEqual({ count: 0 });
    forged.cookies.set("mh.cart", "not-a-token");
    expect((await forged.request("GET", "/api/cart")).status).toBe(200);
  });

  test("updates and removals only touch lines in this cart", async () => {
    const [v, w] = await plainVariants(2);
    const guest = new Client();
    await add(guest, v!, 2);
    expect(lines((await guest.request("PATCH", `/api/cart/items/${v}`, { quantity: 4 })).body as CartDto)[0]!.quantity).toBe(4);
    expect((await guest.request("PATCH", `/api/cart/items/${w}`, { quantity: 1 })).status).toBe(404);
    expect((await guest.request("PATCH", `/api/cart/items/${v}`, { quantity: 11 })).status).toBe(422);
    expect((await new Client().request("DELETE", `/api/cart/items/${v}`)).status).toBe(404);
    expect(((await guest.request("DELETE", `/api/cart/items/${v}`)).body as CartDto).groups).toEqual([]);
  });
});

describe.skipIf(!enabled)("prices and stock are checked on every read", () => {
  test("sold out and withdrawn variants cannot be added, and show up as such", async () => {
    const [v] = await plainVariants(1);
    const guest = new Client();
    await add(guest, v!, 2);
    await withChange(sql`update inventory set reserved = on_hand where variant_id = ${v}`, sql`update inventory set reserved = 0 where variant_id = ${v}`, async () => {
      expect((await add(guest, v!)).body).toEqual({ error: "out_of_stock" });
      const line = await lineOf(guest, v!);
      expect(line).toMatchObject({ availability: "out_of_stock", maxQuantity: 0, lineTotal: { amount: 0 } });
      expect((await cart(guest)).summary.itemCount).toBe(0);
    });
    await withChange(sql`update product_variants set is_active = false where id = ${v}`, sql`update product_variants set is_active = true where id = ${v}`, async () => {
      expect((await add(guest, v!)).status).toBe(409);
      expect((await lineOf(guest, v!)).availability).toBe("unavailable");
    });
  });

  test("less stock than the line holds: only what is left counts", async () => {
    const [v] = await plainVariants(1);
    const guest = new Client();
    await add(guest, v!, 5);
    const [inv] = await rows<{ onHand: number }>(sql`select on_hand as "onHand" from inventory where variant_id = ${v}`);
    await withChange(sql`update inventory set on_hand = reserved + 2 where variant_id = ${v}`, sql`update inventory set on_hand = ${inv!.onHand} where variant_id = ${v}`, async () => {
      const dto = await cart(guest);
      expect(lines(dto)[0]).toMatchObject({ quantity: 5, availability: "insufficient", maxQuantity: 2 });
      expect(dto.summary.itemCount).toBe(2);
      expect(dto.hasIssues).toBe(true);
      // Asking for more than is left sets what is left
      expect(lines((await guest.request("PATCH", `/api/cart/items/${v}`, { quantity: 5 })).body as CartDto)[0]!.quantity).toBe(2);
    });
  });

  test("a price change is flagged until the shopper acknowledges it", async () => {
    const [v] = await plainVariants(1);
    const guest = new Client();
    await add(guest, v!, 2);
    const before = (await lineOf(guest, v!)).unitPrice.amount;
    await withChange(sql`update product_variants set price_amount = price_amount + 1000, compare_at_amount = null where id = ${v}`, sql`update product_variants set price_amount = ${before} where id = ${v}`, async () => {
      const line = await lineOf(guest, v!);
      expect(line.previousPrice).toEqual({ amount: before, currency: "THB" });
      expect(line.unitPrice.amount).toBe(before + 1000);
      expect(line.lineTotal.amount).toBe((before + 1000) * 2);
      const acked = (await guest.request("POST", "/api/cart/acknowledge")).body as CartDto;
      expect(lines(acked)[0]!.previousPrice).toBeNull();
      expect(acked.hasIssues).toBe(false);
    });
  });

  test("totals: flash-deal savings are the discount, to the satang", async () => {
    const [deal] = await rows<{ id: string; price: number; dealAmount: number }>(sql`
      select pv.id, pv.price_amount as price, f.deal_amount as "dealAmount" from flash_deals f
      join product_variants pv on pv.id = f.variant_id and pv.is_active and f.deal_amount < pv.price_amount
      join inventory i on i.variant_id = pv.id and i.on_hand - i.reserved >= 3
      where f.starts_at <= now() and f.ends_at > now() order by pv.sku limit 1`);
    expect(deal).toBeDefined();
    const [plain] = await plainVariants(1);
    const guest = new Client();
    await add(guest, deal!.id, 2);
    const dto = ((await add(guest, plain!, 1)).body as AddToCartResponse).cart;
    const plainPrice = (await lineOf(guest, plain!)).unitPrice.amount;
    expect(dto.summary).toEqual({
      itemCount: 3,
      subtotal: { amount: deal!.price * 2 + plainPrice, currency: "THB" },
      discount: { amount: (deal!.price - deal!.dealAmount) * 2, currency: "THB" },
      coupon: { amount: 0, currency: "THB" },
      total: { amount: deal!.dealAmount * 2 + plainPrice, currency: "THB" },
    });
  });
});

describe.skipIf(!enabled)("merge on sign-in", () => {
  test("guest lines join the member cart: same variant adds up (max 10), nothing duplicated", async () => {
    const [v, w] = await plainVariants(2);
    const { client: member, email } = await verifiedClient("merge");
    await add(member, v!, 2);
    const me = await member.request("GET", "/api/account/me");

    const guest = new Client();
    await add(guest, v!, 9);
    await add(guest, w!, 1);
    const guestHash = hashGuestToken(guest.cookies.get("mh.cart")!);
    const signIn = await guest.request("POST", "/api/auth/sign-in/email", { email, password: PASSWORD });
    expect(signIn.status).toBe(200);
    // The guest cookie is dropped on the sign-in response
    expect(signIn.headers.getSetCookie().some((c) => c.startsWith("mh.cart=;") || /^mh\.cart=[^;]*;.*Max-Age=0/i.test(c))).toBe(true);
    expect(guest.cookies.has("mh.cart")).toBe(false);

    const merged = await cart(guest);
    expect(lines(merged).map((l) => [l.variantId, l.quantity]).sort()).toEqual([[v, 10], [w, 1]].sort() as [string, number][]);
    expect(await cartRowCount(me.body.user.id)).toBe(2);
    expect((await guest.request("GET", "/api/cart/count")).body).toEqual({ count: 11 });
    // The guest cart is gone
    expect(await rows(sql`select id from carts where guest_token_hash = ${guestHash}`)).toEqual([]);
  });

  test("signing in through the email verification link merges too", async () => {
    const [v] = await plainVariants(1);
    const guest = new Client();
    await add(guest, v!, 3);
    const { client } = await verifiedClient("merge-verify", guest);
    const me = await client.request("GET", "/api/account/me");
    expect(me.status).toBe(200);
    expect((await lineOf(client, v!)).quantity).toBe(3);
    expect(await cartRowCount(me.body.user.id)).toBe(1);
  });
});

describe.skipIf(!enabled)("wishlist", () => {
  test("needs a session", async () => {
    expect((await new Client().request("GET", "/api/wishlist")).status).toBe(401);
    const [v] = await plainVariants(1);
    expect((await new Client().request("PUT", `/api/wishlist/items/${v}`)).status).toBe(401);
  });

  test("add is idempotent; move to cart adds one unit and removes it from the list", async () => {
    const [v, w] = await plainVariants(2);
    const { client } = await verifiedClient("wish");
    await client.request("PUT", `/api/wishlist/items/${v}`);
    const twice = await client.request("PUT", `/api/wishlist/items/${v}`);
    await client.request("PUT", `/api/wishlist/items/${w}`);
    expect(twice.body.variantIds).toEqual([v]);
    const list = (await client.request("GET", "/api/wishlist")).body;
    expect(list.items).toHaveLength(2);
    expect(list.items[0]).toMatchObject({ variantId: w, availability: "ok" });

    expect((await client.request("POST", `/api/wishlist/items/${v}/move-to-cart`)).body).toEqual({ count: 1 });
    expect((await client.request("GET", "/api/wishlist/ids")).body.variantIds).toEqual([w]);
    expect((await lineOf(client, v!)).quantity).toBe(1);
    expect((await client.request("POST", `/api/wishlist/items/${v}/move-to-cart`)).status).toBe(404);
    expect((await client.request("DELETE", `/api/wishlist/items/${w}`)).body.variantIds).toEqual([]);
    expect((await client.request("PUT", `/api/wishlist/items/00000000-0000-4000-8000-000000000000`)).status).toBe(404);
  });

  test("a sold-out item stays in the wishlist when moving fails", async () => {
    const [v] = await plainVariants(1);
    const { client } = await verifiedClient("wish-soldout");
    await client.request("PUT", `/api/wishlist/items/${v}`);
    await withChange(sql`update inventory set reserved = on_hand where variant_id = ${v}`, sql`update inventory set reserved = 0 where variant_id = ${v}`, async () => {
      expect((await client.request("POST", `/api/wishlist/items/${v}/move-to-cart`)).body).toEqual({ error: "out_of_stock" });
      expect((await client.request("GET", "/api/wishlist/ids")).body.variantIds).toEqual([v]);
    });
  });
});
