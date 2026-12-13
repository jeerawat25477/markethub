import { describe, expect, test } from "bun:test";
import type { CartDto, CheckoutDto, OrderDetailDto, PlaceOrderResponse } from "@repo/contracts";

/**
 * Store coupons end to end: cart → checkout → order → payment or cancel, and the limits
 * under concurrency. Runs only through `bun run test:integration` (fresh seeded DB).
 */
const enabled = process.env.INTEGRATION_DB === "1";
const { db, sql } = enabled ? { ...(await import("@repo/db")), ...(await import("drizzle-orm")) } : ({} as never);
const { Client, ORIGIN, verifiedClient } = enabled ? await import("../../testing/client") : ({} as typeof import("../../testing/client"));
const { app } = enabled ? await import("../../app") : ({} as never);
const { env } = enabled ? await import("../../env") : ({} as never);
const { signWebhook, mockWebhookBody, SIGNATURE_HEADER } = await import("@repo/queue");
const jobs = enabled ? await import("../../../../worker/src/jobs/maintenance") : ({} as never);
type Client = InstanceType<typeof Client>;

const rows = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)) as unknown as T[];
const one = async <T>(q: ReturnType<typeof sql>) => (await rows<T>(q))[0]!;

/** A sellable variant with stock and no flash deal, plus its store. Offsets keep test files apart. */
async function variantAt(offset: number): Promise<{ id: string; price: number; storeId: string }> {
  const [v] = await rows<{ id: string; price: number; storeId: string }>(sql`
    select pv.id, pv.price_amount as price, p.store_id as "storeId" from product_variants pv
    join products p on p.id = pv.product_id and p.status = 'active' and p.deleted_at is null
    join stores s on s.id = p.store_id and s.status = 'active'
    join inventory i on i.variant_id = pv.id and i.on_hand - i.reserved >= 20
    where pv.is_active and not exists (select 1 from flash_deals f where f.variant_id = pv.id and f.starts_at <= now() and f.ends_at > now())
    order by pv.sku asc limit 1 offset ${offset}`);
  if (!v) throw new Error("seed has too few plain variants");
  return v;
}

let seq = 0;
/** A coupon for a store, valid now unless overridden. Returns its code. */
async function makeCoupon(
  storeId: string,
  o: Partial<{ kind: "percent" | "amount"; percentOff: number; amountOff: number; minSpend: number; usageLimit: number | null; perUserLimit: number; active: boolean }> = {},
) {
  const code = `IT${Date.now().toString(36).toUpperCase()}${++seq}`;
  const kind = o.kind ?? "amount";
  await db.execute(sql`
    insert into coupons (store_id, code, kind, percent_off, amount_off, min_spend_amount, starts_at, ends_at, usage_limit, per_user_limit, is_active)
    values (${storeId}, ${code}, ${kind}, ${kind === "percent" ? (o.percentOff ?? 10) : null}, ${kind === "amount" ? (o.amountOff ?? 1_000) : null},
      ${o.minSpend ?? 0}, now() - interval '1 hour', now() + interval '1 day', ${o.usageLimit ?? null}, ${o.perUserLimit ?? 5}, ${o.active ?? true})`);
  return code;
}

const couponRow = (code: string) =>
  one<{ usedCount: number }>(sql`select used_count as "usedCount" from coupons where code = ${code}`);
const redemptions = (orderId: string) =>
  rows<{ status: string; amount: number }>(sql`select status, amount from coupon_redemptions where order_id = ${orderId}`);

async function shopper(tag: string) {
  const { client } = await verifiedClient(tag);
  const res = await client.request("POST", "/api/account/addresses", {
    recipientName: "ทดสอบ คูปอง",
    phone: "0812345678",
    line1: "99/1 ถนนสีลม",
    subdistrictId: 100402,
    postalCode: "10500",
    isDefault: true,
  });
  expect(res.status).toBe(201);
  return client;
}

const addToCart = (c: Client, variantId: string, quantity: number) => c.request("POST", "/api/cart/items", { variantId, quantity });
const applyInCart = (c: Client, storeId: string, code: string) => c.request("PUT", "/api/cart/coupons", { storeId, code });
const buyNow = async (c: Client, variantId: string, quantity = 1) =>
  (await c.request("POST", "/api/checkout/sessions", { source: "buy_now", variantId, quantity })).body.id as string;
const fromCart = async (c: Client) => (await c.request("POST", "/api/checkout/sessions", { source: "cart" })).body.id as string;
const quote = async (c: Client, id: string) => (await c.request("GET", `/api/checkout/sessions/${id}`)).body as CheckoutDto;
const setCoupon = (c: Client, id: string, storeId: string, code: string | null) =>
  c.request("PATCH", `/api/checkout/sessions/${id}`, { coupon: { storeId, code } });
const place = (c: Client, sessionId: string) => c.request("POST", "/api/orders", { sessionId }, { "idempotency-key": crypto.randomUUID() });
const order = async (c: Client, id: string) => (await c.request("GET", `/api/orders/${id}`)).body as OrderDetailDto;

async function webhook(orderId: string, outcome: "succeeded" | "failed") {
  const p = await one<{ ref: string; amount: number }>(sql`select provider_ref as ref, amount from payments where order_id = ${orderId}`);
  const body = mockWebhookBody({ eventId: `evt_${crypto.randomUUID()}`, providerRef: p.ref, outcome, amount: p.amount });
  const res = await app.handle(
    new Request(`${ORIGIN}/api/payments/webhook/mock`, {
      method: "POST",
      headers: { "content-type": "application/json", [SIGNATURE_HEADER]: signWebhook(env.MOCK_PAYMENT_SECRET, body) },
      body,
    }),
  );
  return ((await res.json()) as { result?: string }).result;
}

describe.skipIf(!enabled)("store coupons in the cart", () => {
  test("unknown codes are refused; a code below its minimum is kept and says how much is missing", async () => {
    const v = await variantAt(40);
    const other = await one<{ id: string }>(sql`select id from stores where id <> ${v.storeId} and status = 'active' limit 1`);
    const guest = new Client();
    await addToCart(guest, v.id, 1);

    let res = await applyInCart(guest, v.storeId, "NOPE-0000");
    expect(res.status).toBe(422);
    expect(res.body).toEqual({ error: "coupon_rejected", reason: "not_found" });
    // A code of this store typed for a store not in the cart
    const code = await makeCoupon(v.storeId, { amountOff: 1_000, minSpend: v.price * 2 });
    expect((await applyInCart(guest, other.id, code)).status).toBe(404);
    expect((await applyInCart(guest, v.storeId, await makeCoupon(v.storeId, { active: false }))).body).toMatchObject({ reason: "inactive" });

    res = await applyInCart(guest, v.storeId, code.toLowerCase() + " ");
    expect(res.status).toBe(200);
    let cart = res.body as CartDto;
    expect(cart.groups[0]!.coupon).toEqual({
      code,
      discount: { amount: 0, currency: "THB" },
      issue: { reason: "min_spend", shortBy: { amount: v.price, currency: "THB" } },
    });

    cart = (await guest.request("PATCH", `/api/cart/items/${v.id}`, { quantity: 2 })).body as CartDto;
    expect(cart.groups[0]!.coupon).toMatchObject({ code, discount: { amount: 1_000 }, issue: null });
    expect(cart.summary.coupon.amount).toBe(1_000);
    expect(cart.summary.total.amount).toBe(v.price * 2 - 1_000);

    cart = (await guest.request("DELETE", `/api/cart/coupons/${v.storeId}`)).body as CartDto;
    expect(cart.groups[0]!.coupon).toBeNull();
    expect(cart.summary.total.amount).toBe(v.price * 2);
  });
});

describe.skipIf(!enabled)("store coupons through checkout", () => {
  test("cart coupon → checkout → order → paid: amounts agree to the satang and the use is kept", async () => {
    const v = await variantAt(41);
    const code = await makeCoupon(v.storeId, { kind: "percent", percentOff: 15, usageLimit: 10 });
    const client = await shopper("coupon-paid");
    await addToCart(client, v.id, 3);
    expect((await applyInCart(client, v.storeId, code)).status).toBe(200);

    const sessionId = await fromCart(client);
    const q = await quote(client, sessionId);
    expect(q.blockers).toEqual([]);
    const expected = Math.floor((2 * v.price * 3 * 15 + 100) / 200);
    expect(q.groups[0]!.coupon).toMatchObject({ code, discount: { amount: expected }, issue: null });
    expect(q.totals.coupon.amount).toBe(expected);
    expect(q.totals.total.amount).toBe(q.totals.subtotal.amount - q.totals.discount.amount + q.totals.shipping.amount);

    const { orderId } = (await place(client, sessionId)).body as PlaceOrderResponse;
    expect(await redemptions(orderId)).toEqual([{ status: "reserved", amount: expected }]);
    expect((await couponRow(code)).usedCount).toBe(1);
    const sums = await one<{ so: number; items: number; discount: number; orderDiscount: number }>(sql`
      select so.coupon_amount as so, (select sum(oi.coupon_amount)::int from order_items oi where oi.seller_order_id = so.id) as items,
        so.discount_amount as discount, o.discount_amount as "orderDiscount"
      from seller_orders so join orders o on o.id = so.order_id where so.order_id = ${orderId}`);
    expect(sums).toEqual({ so: expected, items: expected, discount: expected, orderDiscount: expected });

    expect(await webhook(orderId, "succeeded")).toBe("paid");
    expect(await redemptions(orderId)).toEqual([{ status: "redeemed", amount: expected }]);
    const detail = await order(client, orderId);
    expect(detail.sellerOrders[0]!.couponCode).toBe(code);
    expect(detail.totals.coupon.amount).toBe(expected);
    // The store's items left the cart, so its coupon left too: it would block the next checkout there
    const cart = (await client.request("GET", "/api/cart")).body as CartDto;
    expect(cart.groups).toEqual([]);
    expect(await one<{ coupons: object }>(sql`select c.coupons from carts c join orders o on o.user_id = c.user_id where o.id = ${orderId}`)).toEqual({ coupons: {} });
  });

  test("a failed payment and an expired order both give the use back", async () => {
    const v = await variantAt(42);
    const code = await makeCoupon(v.storeId, { usageLimit: 5 });
    const client = await shopper("coupon-cancel");

    for (const end of ["failed", "expired"] as const) {
      const sessionId = await buyNow(client, v.id, 1);
      expect((await setCoupon(client, sessionId, v.storeId, code)).status).toBe(200);
      const { orderId } = (await place(client, sessionId)).body as PlaceOrderResponse;
      expect((await couponRow(code)).usedCount).toBe(1);
      if (end === "failed") expect(await webhook(orderId, "failed")).toBe("failed");
      else {
        await db.execute(sql`update orders set payment_expires_at = now() - interval '61 minutes' where id = ${orderId}`);
        expect(await jobs.expireUnpaidOrders()).toBeGreaterThanOrEqual(1);
      }
      expect(await redemptions(orderId)).toEqual([{ status: "released", amount: 1_000 }]);
      expect((await couponRow(code)).usedCount).toBe(0);
    }
  });

  test("the last use of a coupon goes to exactly one of two buyers at once", async () => {
    const v = await variantAt(43);
    const code = await makeCoupon(v.storeId, { usageLimit: 1 });
    const buyers = await Promise.all([shopper("coupon-race-a"), shopper("coupon-race-b")]);
    const sessions = await Promise.all(buyers.map((b) => buyNow(b, v.id, 1)));
    for (const [i, b] of buyers.entries()) expect((await setCoupon(b, sessions[i]!, v.storeId, code)).status).toBe(200);
    const before = await one<{ reserved: number }>(sql`select reserved from inventory where variant_id = ${v.id}`);

    const results = await Promise.all(buyers.map((b, i) => place(b, sessions[i]!)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)!.body).toMatchObject({ error: "coupon_unavailable" });
    expect((await couponRow(code)).usedCount).toBe(1);
    // The refused order left nothing behind: only one unit is held
    expect((await one<{ reserved: number }>(sql`select reserved from inventory where variant_id = ${v.id}`)).reserved).toBe(before.reserved + 1);
  });

  test("per-buyer limit, minimum spend and a used-up code block the order with a reason", async () => {
    const v = await variantAt(44);
    const code = await makeCoupon(v.storeId, { perUserLimit: 1 });
    const client = await shopper("coupon-limit");
    const first = await buyNow(client, v.id);
    await setCoupon(client, first, v.storeId, code);
    const { orderId } = (await place(client, first)).body as PlaceOrderResponse;
    expect(await webhook(orderId, "succeeded")).toBe("paid");

    // Used once already: refused when typed again
    const second = await buyNow(client, v.id);
    const res = await setCoupon(client, second, v.storeId, code);
    expect(res.status).toBe(422);
    expect(res.body).toEqual({ error: "coupon_rejected", reason: "per_user_limit" });

    // A code that stops qualifying after it was chosen blocks the order until removed
    const pricey = await makeCoupon(v.storeId, { minSpend: v.price });
    await setCoupon(client, second, v.storeId, pricey);
    await db.execute(sql`update coupons set min_spend_amount = ${v.price + 1} where code = ${pricey}`);
    let q = await quote(client, second);
    expect(q.blockers).toContain("coupon_invalid");
    expect(q.groups[0]!.coupon?.issue).toEqual({ reason: "min_spend", shortBy: { amount: 1, currency: "THB" } });
    expect((await place(client, second)).body).toMatchObject({ error: "blocked", blockers: ["coupon_invalid"] });
    q = (await setCoupon(client, second, v.storeId, null)).body as CheckoutDto;
    expect(q.blockers).toEqual([]);
    expect(q.groups[0]!.coupon).toBeNull();
  });
});
