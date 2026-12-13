import { describe, expect, test } from "bun:test";
import type { CheckoutDto, OrderDetailDto, OrderList, PlaceOrderResponse } from "@repo/contracts";

/**
 * Checkout → order → mock payment webhook → stock, end to end through the API, plus the
 * worker's expiry jobs. Runs only through `bun run test:integration` (fresh seeded DB).
 * Tests that change catalog stock put it back afterwards.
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

/** Distinct sellable variants with plenty of stock and no running flash deal. */
async function plainVariants(n: number, minStock = 20, offset = 0): Promise<{ id: string; price: number }[]> {
  const found = await rows<{ id: string; price: number }>(sql`
    select pv.id, pv.price_amount as price from product_variants pv
    join products p on p.id = pv.product_id and p.status = 'active' and p.deleted_at is null
    join stores s on s.id = p.store_id and s.status = 'active'
    join inventory i on i.variant_id = pv.id and i.on_hand - i.reserved >= ${minStock}
    where pv.is_active and not exists (select 1 from flash_deals f where f.variant_id = pv.id and f.starts_at <= now() and f.ends_at > now())
    order by pv.sku desc limit ${n} offset ${offset}`);
  if (found.length < n) throw new Error("seed has too few plain variants");
  return found;
}

const stockOf = (variantId: string) =>
  one<{ onHand: number; reserved: number }>(sql`select on_hand as "onHand", reserved from inventory where variant_id = ${variantId}`);

/** sum(movements) must always equal the inventory row. */
async function ledgerMatches(variantId: string) {
  const r = await one<{ ok: boolean }>(sql`
    select (i.on_hand = coalesce(sum(m.delta_on_hand), 0) and i.reserved = coalesce(sum(m.delta_reserved), 0)) as ok
    from inventory i left join inventory_movements m on m.variant_id = i.variant_id
    where i.variant_id = ${variantId} group by i.on_hand, i.reserved`);
  return r.ok;
}

async function shopper(tag: string) {
  const { client, email } = await verifiedClient(tag);
  const res = await client.request("POST", "/api/account/addresses", {
    recipientName: "ทดสอบ สั่งซื้อ",
    phone: "0812345678",
    line1: "99/1 ถนนสีลม",
    subdistrictId: 100402,
    postalCode: "10500",
    isDefault: true,
  });
  expect(res.status).toBe(201);
  return { client, email };
}

const buyNow = async (c: Client, variantId: string, quantity = 1) =>
  (await c.request("POST", "/api/checkout/sessions", { source: "buy_now", variantId, quantity })).body.id as string;
const fromCart = async (c: Client) => (await c.request("POST", "/api/checkout/sessions", { source: "cart" })).body.id as string;
const quote = async (c: Client, id: string) => (await c.request("GET", `/api/checkout/sessions/${id}`)).body as CheckoutDto;
const place = (c: Client, sessionId: string, key: string | null = crypto.randomUUID()) =>
  c.request("POST", "/api/orders", { sessionId }, key ? { "idempotency-key": key } : {});
const order = async (c: Client, id: string) => (await c.request("GET", `/api/orders/${id}`)).body as OrderDetailDto;
const paymentOf = (orderId: string) =>
  one<{ ref: string; amount: number; status: string }>(sql`select provider_ref as ref, amount, status from payments where order_id = ${orderId}`);

/** Delivers a signed webhook exactly like the worker does. */
async function webhook(orderId: string, outcome: "succeeded" | "failed", opts: { eventId?: string; secret?: string } = {}) {
  const p = await paymentOf(orderId);
  const body = mockWebhookBody({ eventId: opts.eventId ?? `evt_${crypto.randomUUID()}`, providerRef: p.ref, outcome, amount: p.amount });
  const res = await app.handle(
    new Request(`${ORIGIN}/api/payments/webhook/mock`, {
      method: "POST",
      headers: { "content-type": "application/json", [SIGNATURE_HEADER]: signWebhook(opts.secret ?? env.MOCK_PAYMENT_SECRET, body) },
      body,
    }),
  );
  return { status: res.status, body: (await res.json()) as { result?: string; error?: string } };
}

/** Pretends the order's time limit passed `minutes` ago. */
const expire = (orderId: string, minutes = 1) =>
  db.execute(sql`
    with o as (update orders set payment_expires_at = now() - make_interval(mins => ${minutes}) where id = ${orderId} returning id)
    update stock_reservations set expires_at = now() - make_interval(mins => ${minutes}) where order_id in (select id from o)`);

describe.skipIf(!enabled)("checkout and payment", () => {
  test("cart → quote → express shipping → order → paid: stock sold, cart emptied, email queued", async () => {
    const [v] = await plainVariants(1);
    const { client, email } = await shopper("buy");
    await client.request("POST", "/api/cart/items", { variantId: v!.id, quantity: 2 });
    const before = await stockOf(v!.id);

    const sessionId = await fromCart(client);
    let q = await quote(client, sessionId);
    expect(q.blockers).toEqual([]);
    expect(q.address?.recipientName).toBe("ทดสอบ สั่งซื้อ");
    const group = q.groups[0]!;
    expect(group.shippingOptions.map((o) => o.code)).toEqual(["standard", "express"]);
    expect(q.totals.total.amount).toBe(q.totals.subtotal.amount - q.totals.discount.amount + q.totals.shipping.amount);

    q = (await client.request("PATCH", `/api/checkout/sessions/${sessionId}`, { shipping: { storeId: group.storeId, code: "express" } })).body;
    expect(q.groups[0]!.shippingCode).toBe("express");
    expect(q.totals.shipping.amount).toBe(8_000);
    expect(q.totals.total.amount).toBe(v!.price * 2 + 8_000);

    const placed = await place(client, sessionId);
    expect(placed.status).toBe(200);
    const { orderId, number, paymentUrl } = placed.body as PlaceOrderResponse;
    expect(number).toMatch(/^MH-\d{6}-[0-9A-Z]{6}$/);
    expect(paymentUrl).toContain("/pay/mock/mock_");
    expect(await stockOf(v!.id)).toEqual({ onHand: before.onHand, reserved: before.reserved + 2 });

    let detail = await order(client, orderId);
    expect(detail).toMatchObject({ status: "pending_payment", payment: { status: "pending" } });
    expect(detail.payment?.payUrl).toBe(paymentUrl);
    expect(detail.totals.total.amount).toBe(q.totals.total.amount);
    expect(detail.sellerOrders[0]!.shipping.code).toBe("express");

    expect((await webhook(orderId, "succeeded")).body.result).toBe("paid");
    expect(await stockOf(v!.id)).toEqual({ onHand: before.onHand - 2, reserved: before.reserved });
    expect(await ledgerMatches(v!.id)).toBe(true);

    detail = await order(client, orderId);
    expect(detail).toMatchObject({ status: "paid", payment: { status: "succeeded", payUrl: null } });
    expect((await client.request("GET", "/api/cart")).body.groups).toEqual([]);
    const mail = await one<{ n: number }>(sql`
      select count(*)::int as n from outbox_events where type = 'email.send' and payload->>'to' = ${email} and payload->>'subject' like ${"%" + number + "%"}`);
    expect(mail.n).toBe(1);

    const list = (await client.request("GET", "/api/orders")).body as OrderList;
    expect(list.items.map((o) => o.number)).toContain(number);
    // The session was used up
    expect((await place(client, sessionId)).status).toBe(409);
  });

  test("a repeated webhook event changes nothing; a bad signature is refused", async () => {
    const [v] = await plainVariants(1, 20, 1);
    const { client } = await shopper("dup");
    const { orderId } = (await place(client, await buyNow(client, v!.id))).body as PlaceOrderResponse;
    const eventId = `evt_${crypto.randomUUID()}`;
    expect((await webhook(orderId, "succeeded", { eventId })).body.result).toBe("paid");
    const after = await stockOf(v!.id);
    expect((await webhook(orderId, "succeeded", { eventId })).body.result).toBe("duplicate");
    expect((await webhook(orderId, "failed")).body.result).toBe("ignored");
    expect(await stockOf(v!.id)).toEqual(after);
    expect((await webhook(orderId, "succeeded", { secret: "x".repeat(40) })).status).toBe(401);
  });

  test("a failed payment releases the stock, cancels the order and keeps the cart", async () => {
    const [v] = await plainVariants(1, 20, 2);
    const { client } = await shopper("fail");
    await client.request("POST", "/api/cart/items", { variantId: v!.id, quantity: 1 });
    const before = await stockOf(v!.id);
    const { orderId } = (await place(client, await fromCart(client))).body as PlaceOrderResponse;
    expect((await webhook(orderId, "failed")).body.result).toBe("failed");
    expect(await stockOf(v!.id)).toEqual(before);
    expect(await order(client, orderId)).toMatchObject({ status: "cancelled", cancelReason: "payment_failed", payment: { status: "failed" } });
    expect((await client.request("GET", "/api/cart")).body.summary.itemCount).toBe(1);
    expect(await ledgerMatches(v!.id)).toBe(true);
  });
});

describe.skipIf(!enabled)("idempotency", () => {
  test("the same key returns the same order; a key reused for another request is refused; no key is refused", async () => {
    const [v] = await plainVariants(1, 20, 3);
    const { client } = await shopper("idem");
    const sessionId = await buyNow(client, v!.id);
    const key = crypto.randomUUID();
    const [a, b] = [await place(client, sessionId, key), await place(client, sessionId, key)];
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(b.body.orderId).toBe(a.body.orderId);
    const n = await one<{ n: number }>(sql`select count(*)::int as n from orders o join payments p on p.order_id = o.id where o.id = ${a.body.orderId}`);
    expect(n.n).toBe(1);

    expect((await place(client, await buyNow(client, v!.id), key)).status).toBe(422);
    expect((await place(client, await buyNow(client, v!.id), null)).status).toBe(400);
    await webhook(a.body.orderId, "failed");
  });

  test("two clicks at once place one order", async () => {
    const [v] = await plainVariants(1, 20, 4);
    const { client } = await shopper("double");
    const sessionId = await buyNow(client, v!.id);
    const key = crypto.randomUUID();
    const results = await Promise.all([place(client, sessionId, key), place(client, sessionId, key)]);
    const ok = results.filter((r) => r.status === 200);
    expect(ok.length).toBeGreaterThanOrEqual(1);
    expect(new Set(ok.map((r) => r.body.orderId)).size).toBe(1);
    for (const r of results.filter((r) => r.status !== 200)) expect(r.body.error).toBe("request_in_progress");
    await webhook(ok[0]!.body.orderId, "failed");
  });
});

describe.skipIf(!enabled)("stock", () => {
  test("20 shoppers at once for the last 5 units: exactly 5 orders", async () => {
    const [v] = await plainVariants(1, 20, 5);
    const original = await stockOf(v!.id);
    const shoppers = [];
    for (let i = 0; i < 20; i++) shoppers.push((await shopper(`race${i}`)).client);
    const sessions = await Promise.all(shoppers.map((c) => buyNow(c, v!.id)));
    // Leave exactly 5 available (recorded as an adjustment so the ledger still matches)
    const cut = original.onHand - original.reserved - 5;
    await db.execute(sql`update inventory set on_hand = on_hand - ${cut} where variant_id = ${v!.id}`);
    await db.execute(sql`insert into inventory_movements (variant_id, delta_on_hand, reason, note) values (${v!.id}, ${-cut}, 'adjust', 'test')`);
    try {
      const results = await Promise.all(shoppers.map((c, i) => place(c, sessions[i]!)));
      const ok = results.filter((r) => r.status === 200);
      expect(ok).toHaveLength(5);
      expect(results.filter((r) => r.status === 409)).toHaveLength(15);
      const now = await stockOf(v!.id);
      expect(now.onHand - now.reserved).toBe(0);
      expect(now.reserved).toBe(original.reserved + 5);
      expect(await ledgerMatches(v!.id)).toBe(true);
      for (const r of ok) await webhook(r.body.orderId, "failed");
      expect(await stockOf(v!.id)).toEqual({ onHand: original.onHand - cut, reserved: original.reserved });
    } finally {
      await db.execute(sql`update inventory set on_hand = on_hand + ${cut} where variant_id = ${v!.id}`);
      await db.execute(sql`insert into inventory_movements (variant_id, delta_on_hand, reason, note) values (${v!.id}, ${cut}, 'adjust', 'test')`);
    }
  }, 60_000);
});

describe.skipIf(!enabled)("what blocks an order", () => {
  test("price change, sold out, no address, someone else's session/address/order", async () => {
    const [v, w] = await plainVariants(2, 20, 6);
    const { client } = await shopper("block");

    await client.request("POST", "/api/cart/items", { variantId: v!.id, quantity: 1 });
    await db.execute(sql`update cart_items set price_seen_amount = price_seen_amount + 100 where variant_id = ${v!.id}`);
    const sessionId = await fromCart(client);
    expect((await quote(client, sessionId)).blockers).toEqual(["price_changed"]);
    const refused = await place(client, sessionId);
    expect(refused.status).toBe(409);
    expect(refused.body).toEqual({ error: "blocked", blockers: ["price_changed"] });
    await client.request("POST", "/api/cart/acknowledge");
    expect((await quote(client, sessionId)).blockers).toEqual([]);

    const soldOut = await one<{ id: string }>(sql`select variant_id as id from inventory where on_hand - reserved = 0 limit 1`);
    expect((await quote(client, await buyNow(client, soldOut.id))).blockers).toEqual(["stock"]);

    const stranger = new Client();
    await verifiedClient("stranger", stranger);
    const strangerSession = await buyNow(stranger, w!.id);
    expect((await quote(stranger, strangerSession)).blockers).toEqual(["no_address"]);
    expect((await stranger.request("GET", `/api/checkout/sessions/${sessionId}`)).status).toBe(404);
    const myAddress = (await quote(client, sessionId)).address!.id;
    expect((await stranger.request("PATCH", `/api/checkout/sessions/${strangerSession}`, { addressId: myAddress })).status).toBe(404);

    const { orderId } = (await place(client, sessionId)).body as PlaceOrderResponse;
    expect((await stranger.request("GET", `/api/orders/${orderId}`)).status).toBe(404);
    const ref = (await paymentOf(orderId)).ref;
    expect((await stranger.request("POST", `/api/payments/mock/${ref}/complete`, { outcome: "succeeded" })).status).toBe(404);
    expect((await new Client().request("GET", "/api/orders")).status).toBe(401);
    await webhook(orderId, "failed");
  });
});

describe.skipIf(!enabled)("address added during checkout", () => {
  test("a first address added after the session started is picked up on the next quote", async () => {
    const [v] = await plainVariants(1);
    const client = new Client();
    await verifiedClient("late-address", client);
    const sessionId = await buyNow(client, v!.id);
    expect((await quote(client, sessionId)).blockers).toEqual(["no_address"]);
    const added = await client.request("POST", "/api/account/addresses", {
      recipientName: "ทดสอบ ที่อยู่ทีหลัง",
      phone: "0812345678",
      line1: "1 ถนนพระราม 1",
      subdistrictId: 100402,
      postalCode: "10500",
      isDefault: true,
    });
    expect(added.status).toBe(201);
    const q = await quote(client, sessionId);
    expect(q.blockers).toEqual([]);
    expect(q.address?.recipientName).toBe("ทดสอบ ที่อยู่ทีหลัง");
  });
});

describe.skipIf(!enabled)("time limit", () => {
  test("the worker releases expired stock; a late payment takes it again", async () => {
    const [v] = await plainVariants(1, 20, 8);
    const { client } = await shopper("late");
    const before = await stockOf(v!.id);
    const { orderId } = (await place(client, await buyNow(client, v!.id, 2))).body as PlaceOrderResponse;

    expect(await jobs.releaseExpiredReservations()).toBe(0); // not due yet
    await expire(orderId);
    expect(await jobs.releaseExpiredReservations()).toBeGreaterThanOrEqual(2);
    expect(await stockOf(v!.id)).toEqual(before);
    expect((await order(client, orderId)).status).toBe("pending_payment");

    const ref = (await paymentOf(orderId)).ref;
    expect((await client.request("GET", `/api/payments/mock/${ref}`)).body.payable).toBe(false);
    expect((await client.request("POST", `/api/payments/mock/${ref}/complete`, { outcome: "succeeded" })).status).toBe(409);

    expect((await webhook(orderId, "succeeded")).body.result).toBe("paid");
    expect(await stockOf(v!.id)).toEqual({ onHand: before.onHand - 2, reserved: before.reserved });
    expect(await ledgerMatches(v!.id)).toBe(true);
  });

  test("a late payment for goods sold meanwhile is refunded automatically and logged", async () => {
    const [v] = await plainVariants(1, 20, 9);
    const { client, email } = await shopper("refund");
    const original = await stockOf(v!.id);
    const { orderId, number } = (await place(client, await buyNow(client, v!.id))).body as PlaceOrderResponse;
    await expire(orderId);
    await jobs.releaseExpiredReservations();
    const gone = original.onHand - original.reserved;
    await db.execute(sql`update inventory set on_hand = on_hand - ${gone} where variant_id = ${v!.id}`);
    await db.execute(sql`insert into inventory_movements (variant_id, delta_on_hand, reason, note) values (${v!.id}, ${-gone}, 'adjust', 'test')`);
    try {
      expect((await webhook(orderId, "succeeded")).body.result).toBe("refunded");
      const detail = await order(client, orderId);
      expect(detail).toMatchObject({ status: "cancelled", cancelReason: "out_of_stock_after_payment", payment: { status: "refunded" } });
      expect(detail.payment?.refunded?.amount).toBe(detail.totals.total.amount);
      expect((await one<{ n: number }>(sql`select count(*)::int as n from audit_logs where entity_id = ${orderId} and action = 'payment.auto_refund'`)).n).toBe(1);
      expect(
        (await one<{ n: number }>(sql`select count(*)::int as n from outbox_events where payload->>'to' = ${email} and payload->>'subject' like ${"%" + number + "%"}`)).n,
      ).toBe(1);
      expect(await stockOf(v!.id)).toEqual({ onHand: original.onHand - gone, reserved: original.reserved });
    } finally {
      await db.execute(sql`update inventory set on_hand = on_hand + ${gone} where variant_id = ${v!.id}`);
      await db.execute(sql`insert into inventory_movements (variant_id, delta_on_hand, reason, note) values (${v!.id}, ${gone}, 'adjust', 'test')`);
    }
  });

  test("an order still unpaid an hour after its limit is cancelled", async () => {
    const [v] = await plainVariants(1, 20, 10);
    const { client } = await shopper("timeout");
    const before = await stockOf(v!.id);
    const { orderId } = (await place(client, await buyNow(client, v!.id))).body as PlaceOrderResponse;
    await expire(orderId, 61);
    expect(await jobs.expireUnpaidOrders()).toBeGreaterThanOrEqual(1);
    expect(await order(client, orderId)).toMatchObject({ status: "cancelled", cancelReason: "payment_timeout", payment: { status: "failed" } });
    expect(await stockOf(v!.id)).toEqual(before);
    expect((await webhook(orderId, "succeeded")).body.result).toBe("ignored");
  });
});
