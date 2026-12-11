import { describe, expect, test } from "bun:test";
import type { NotificationList, OrderDetailDto, PlaceOrderResponse, SellerCouponDto, SellerOrderDetail, SellerOrderList } from "@repo/contracts";

/**
 * Seller Center, Phase 5B: the store's own orders (pack → ship → buyer confirms or the
 * worker closes them), notifications and coupons managed by the seller.
 * Runs only through `bun run test:integration` (fresh seeded DB).
 */
const enabled = process.env.INTEGRATION_DB === "1";
const { db, sql } = enabled ? { ...(await import("@repo/db")), ...(await import("drizzle-orm")) } : ({} as never);
const { ORIGIN, verifiedClient } = enabled ? await import("../../testing/client") : ({} as typeof import("../../testing/client"));
const { app } = enabled ? await import("../../app") : ({} as never);
const { env } = enabled ? await import("../../env") : ({} as never);
const { signWebhook, mockWebhookBody, SIGNATURE_HEADER } = await import("@repo/queue");
type Client = Awaited<ReturnType<typeof verifiedClient>>["client"];

const rows = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)) as unknown as T[];
const one = async <T>(q: ReturnType<typeof sql>) => (await rows<T>(q))[0]!;

/** A verified user made seller and member of a seeded store. */
async function sellerOf(storeSlug: string, tag: string) {
  const { client, email } = await verifiedClient(tag);
  const { id: userId } = await one<{ id: string }>(sql`update "user" set role = 'seller' where email = ${email} returning id`);
  const { id: storeId } = await one<{ id: string }>(sql`select id from stores where slug = ${storeSlug}`);
  await db.execute(sql`insert into store_members (store_id, user_id, role) values (${storeId}, ${userId}, 'owner')`);
  return { client, email, storeId };
}

/** A plain variant of the store with enough stock. */
const variantOf = (storeId: string, offset = 0) =>
  one<{ id: string; price: number }>(sql`
    select pv.id, pv.price_amount as price from product_variants pv
    join products p on p.id = pv.product_id and p.status = 'active' and p.store_id = ${storeId}
    join inventory i on i.variant_id = pv.id and i.on_hand - i.reserved >= 20
    where pv.is_active and not exists (select 1 from flash_deals f where f.variant_id = pv.id and f.starts_at <= now() and f.ends_at > now())
    order by pv.sku limit 1 offset ${offset}`);

async function buyer(tag: string) {
  const { client, email } = await verifiedClient(tag);
  const res = await client.request("POST", "/api/account/addresses", {
    recipientName: "ผู้ซื้อ ทดสอบ",
    phone: "0812345678",
    line1: "1 ถนนพระราม 4",
    subdistrictId: 100402,
    postalCode: "10500",
    isDefault: true,
  });
  expect(res.status).toBe(201);
  return { client, email };
}

async function webhookPaid(orderId: string) {
  const p = await one<{ ref: string; amount: number }>(sql`select provider_ref as ref, amount from payments where order_id = ${orderId}`);
  const body = mockWebhookBody({ eventId: `evt_${crypto.randomUUID()}`, providerRef: p.ref, outcome: "succeeded", amount: p.amount });
  await app.handle(
    new Request(`${ORIGIN}/api/payments/webhook/mock`, {
      method: "POST",
      headers: { "content-type": "application/json", [SIGNATURE_HEADER]: signWebhook(env.MOCK_PAYMENT_SECRET, body) },
      body,
    }),
  );
}

/** Buy Now (optionally with a store coupon) and pay. Returns the order id unless `pay` is false. */
async function order(c: Client, variantId: string, opts: { quantity?: number; coupon?: { storeId: string; code: string }; pay?: boolean } = {}) {
  const session = (await c.request("POST", "/api/checkout/sessions", { source: "buy_now", variantId, quantity: opts.quantity ?? 1 })).body.id as string;
  if (opts.coupon) expect((await c.request("PATCH", `/api/checkout/sessions/${session}`, { coupon: opts.coupon })).status).toBe(200);
  const placed = await c.request("POST", "/api/orders", { sessionId: session }, { "idempotency-key": crypto.randomUUID() });
  expect(placed.status).toBe(200);
  const { orderId } = placed.body as PlaceOrderResponse;
  if (opts.pay !== false) await webhookPaid(orderId);
  return orderId;
}

const sellerOrderIdOf = async (orderId: string, storeId: string) =>
  (await one<{ id: string }>(sql`select id from seller_orders where order_id = ${orderId} and store_id = ${storeId}`)).id;

async function internal(path: string, secret = env.INTERNAL_JOB_SECRET) {
  const body = JSON.stringify({});
  const res = await app.handle(
    new Request(`${ORIGIN}/api/internal/jobs/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", [SIGNATURE_HEADER]: signWebhook(secret, body) },
      body,
    }),
  );
  return { status: res.status, body: (await res.json()) as { delivered?: number } };
}

describe.skipIf(!enabled)("seller orders", () => {
  test("paid order → notice + email → pack → ship with tracking → buyer confirms → completed", async () => {
    const shop = await sellerOf("baan-suk", "so-owner");
    const rival = await sellerOf("gadget-hub", "so-rival");
    const v = await variantOf(shop.storeId);
    const { client: me, email: buyerEmail } = await buyer("so-buyer");

    const unpaid = await order(me, v.id, { pay: false });
    const orderId = await order(me, v.id, { quantity: 2 });
    const soId = await sellerOrderIdOf(orderId, shop.storeId);

    // Only paid orders of the seller's own store
    const list = (await shop.client.request("GET", "/api/seller/orders?tab=to_pack")).body as SellerOrderList;
    expect(list.items.map((i) => i.id)).toContain(soId);
    expect(list.items.map((i) => i.id)).not.toContain(await sellerOrderIdOf(unpaid, shop.storeId));
    expect(list.counts.to_pack).toBeGreaterThanOrEqual(1);
    expect((await rival.client.request("GET", `/api/seller/orders/${soId}`)).status).toBe(404);
    expect((await me.request("GET", "/api/seller/orders")).status).toBe(403);

    // The store heard about it: a notice in the bell and an email
    const bell = (await shop.client.request("GET", "/api/notifications")).body as NotificationList;
    expect(bell.items.find((n) => n.type === "order.new" && n.link === `/seller/orders/${soId}`)).toBeDefined();
    expect(bell.unread).toBeGreaterThanOrEqual(1);
    const { number } = await one<{ number: string }>(sql`select number from orders where id = ${orderId}`);
    const mail = await one<{ n: number }>(sql`select count(*)::int as n from outbox_events where type = 'email.send' and payload->>'to' = ${shop.email} and payload->>'subject' like ${"%" + number}`);
    expect(mail.n).toBe(1);

    // Steps in order only
    expect((await shop.client.request("POST", `/api/seller/orders/${soId}/ship`, { carrier: "kerry", trackingNumber: "KER123456789" })).body).toEqual({ error: "wrong_state" });
    let detail = (await shop.client.request("POST", `/api/seller/orders/${soId}/pack`)).body as SellerOrderDetail;
    expect(detail.fulfillmentStatus).toBe("packed");
    expect(detail.orderStatus).toBe("processing");
    expect((await shop.client.request("POST", `/api/seller/orders/${soId}/pack`)).status).toBe(409);
    expect((await shop.client.request("POST", `/api/seller/orders/${soId}/ship`, { carrier: "kerry", trackingNumber: "bad number!" })).status).toBe(422);

    detail = (await shop.client.request("POST", `/api/seller/orders/${soId}/ship`, { carrier: "kerry", trackingNumber: "KER123456789" })).body as SellerOrderDetail;
    expect(detail.fulfillmentStatus).toBe("shipped");
    expect(detail.shipment).toMatchObject({ carrier: "kerry", trackingNumber: "KER123456789", deliveredAt: null });
    expect(detail.shipment!.trackingUrl).toContain("KER123456789");
    expect(await one(sql`select count(*)::int as n, sum(quantity)::int as q from shipment_items si join shipments s on s.id = si.shipment_id where s.seller_order_id = ${soId}`)).toEqual({ n: 1, q: 2 });
    const shippedMail = await one<{ n: number }>(sql`select count(*)::int as n from outbox_events where type = 'email.send' and payload->>'to' = ${buyerEmail} and payload->>'text' like '%KER123456789%'`);
    expect(shippedMail.n).toBe(1);

    // The buyer sees the parcel and confirms it arrived
    let mine = (await me.request("GET", `/api/orders/${orderId}`)).body as OrderDetailDto;
    expect(mine.sellerOrders[0]).toMatchObject({ fulfillmentStatus: "shipped", canConfirmReceipt: true, shipment: { trackingNumber: "KER123456789" } });
    const other = await buyer("so-other");
    expect((await other.client.request("POST", `/api/orders/${orderId}/seller-orders/${soId}/received`)).status).toBe(404);
    mine = (await me.request("POST", `/api/orders/${orderId}/seller-orders/${soId}/received`)).body as OrderDetailDto;
    expect(mine.status).toBe("completed");
    expect(mine.sellerOrders[0]).toMatchObject({ fulfillmentStatus: "delivered", canConfirmReceipt: false, shipment: { deliveredBy: "customer" } });
    expect((await me.request("POST", `/api/orders/${orderId}/seller-orders/${soId}/received`)).status).toBe(409);

    const audited = await rows<{ action: string }>(sql`select action from audit_logs where entity_id = ${soId} order by created_at`);
    expect(audited.map((a) => a.action)).toEqual(["fulfillment.pack", "fulfillment.ship", "fulfillment.deliver"]);
  });

  test("parcels shipped over 7 days ago are closed by the signed auto-deliver job", async () => {
    const shop = await sellerOf("siam-style", "so-auto");
    const v = await variantOf(shop.storeId);
    const { client: me } = await buyer("so-auto-buyer");
    const orderId = await order(me, v.id);
    const soId = await sellerOrderIdOf(orderId, shop.storeId);
    await shop.client.request("POST", `/api/seller/orders/${soId}/pack`);
    await shop.client.request("POST", `/api/seller/orders/${soId}/ship`, { carrier: "flash", trackingNumber: "TH0123456789" });

    expect((await internal("auto-deliver", "wrong-secret-wrong-secret-wrong-secret")).status).toBe(401);
    expect((await internal("auto-deliver")).body.delivered).toBe(0); // shipped just now
    await db.execute(sql`update shipments set shipped_at = now() - interval '8 days' where seller_order_id = ${soId}`);
    expect((await internal("auto-deliver")).body.delivered).toBe(1);
    const mine = (await me.request("GET", `/api/orders/${orderId}`)).body as OrderDetailDto;
    expect(mine.status).toBe("completed");
    expect(mine.sellerOrders[0]!.shipment?.deliveredBy).toBe("auto");
  });
});

describe.skipIf(!enabled)("notifications", () => {
  test("low stock is announced once until read; marking read is per user", async () => {
    const shop = await sellerOf("gadget-hub", "nt-owner");
    const v = await variantOf(shop.storeId, 1);
    const available = await one<{ a: number }>(sql`select (on_hand - reserved)::int as a from inventory where variant_id = ${v.id}`);
    // Selling 1 brings it to the threshold
    await db.execute(sql`update inventory set low_stock_threshold = ${available.a - 1} where variant_id = ${v.id}`);
    const { client: me } = await buyer("nt-buyer");
    await order(me, v.id);
    await order(me, v.id);

    const lows = async () =>
      ((await shop.client.request("GET", "/api/notifications")).body as NotificationList).items.filter((n) => n.type === "stock.low" && n.data.variantId === v.id);
    expect(await lows()).toHaveLength(1);
    expect((await lows())[0]!.data).toMatchObject({ available: available.a - 1 });

    const { unread } = (await shop.client.request("GET", "/api/notifications/unread-count")).body as { unread: number };
    const id = (await lows())[0]!.id;
    // Someone else cannot mark it
    expect(((await me.request("POST", "/api/notifications/read", { ids: [id] })).body as { unread: number }).unread).toBe(0);
    expect(((await shop.client.request("GET", "/api/notifications/unread-count")).body as { unread: number }).unread).toBe(unread);
    expect(((await shop.client.request("POST", "/api/notifications/read", { ids: [id] })).body as { unread: number }).unread).toBe(unread - 1);

    // Read: the next sale below the threshold announces it again
    await order(me, v.id);
    expect(await lows()).toHaveLength(2);
    expect(((await shop.client.request("POST", "/api/notifications/read", { all: true })).body as { unread: number }).unread).toBe(0);
  });
});

describe.skipIf(!enabled)("seller coupons", () => {
  test("create, refuse duplicates and bad values, lock the value once used", async () => {
    const shop = await sellerOf("siam-style", "cp-owner");
    const v = await variantOf(shop.storeId, 2);
    const window = { startsAt: new Date(Date.now() - 60_000).toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString() };
    const base = { kind: "amount", amountOff: 2_000, minSpendAmount: 0, usageLimit: 3, perUserLimit: 1, ...window };

    let res = await shop.client.request("POST", "/api/seller/coupons", { ...base, code: " shop-it1 " });
    expect(res.status).toBe(200);
    const coupon = res.body as SellerCouponDto;
    expect(coupon).toMatchObject({ code: "SHOP-IT1", state: "active", usedCount: 0, amountOff: { amount: 2_000 } });
    expect((await shop.client.request("POST", "/api/seller/coupons", { ...base, code: "SHOP-IT1" })).body).toEqual({ error: "code_taken" });
    expect((await shop.client.request("POST", "/api/seller/coupons", { ...base, code: "SHOP-IT2", kind: "percent" })).body).toEqual({ error: "invalid_value" });
    expect((await shop.client.request("POST", "/api/seller/coupons", { ...base, code: "SHOP-IT3", endsAt: window.startsAt })).body).toEqual({ error: "invalid_dates" });

    // Before any use the value can change
    res = await shop.client.request("PATCH", `/api/seller/coupons/${coupon.id}`, { amountOff: 2_500 });
    expect((res.body as SellerCouponDto).amountOff?.amount).toBe(2_500);

    const { client: me } = await buyer("cp-buyer");
    await order(me, v.id, { coupon: { storeId: shop.storeId, code: "shop-it1" } });
    expect((await shop.client.request("PATCH", `/api/seller/coupons/${coupon.id}`, { amountOff: 1_000 })).body).toEqual({ error: "coupon_in_use" });
    expect((await shop.client.request("PATCH", `/api/seller/coupons/${coupon.id}`, { usageLimit: null, isActive: false })).body).toMatchObject({
      usedCount: 1,
      usageLimit: null,
      state: "disabled",
    });
    // Another store cannot see or touch it
    const rival = await sellerOf("baan-suk", "cp-rival");
    expect((await rival.client.request("PATCH", `/api/seller/coupons/${coupon.id}`, { isActive: true })).status).toBe(404);
    const audits = await one<{ n: number }>(sql`select count(*)::int as n from audit_logs where entity_id = ${coupon.id}`);
    expect(audits.n).toBe(3);
  });
});
