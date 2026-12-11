import { describe, expect, test } from "bun:test";
import type { FinanceSummary, OrderDetailDto, PlaceOrderResponse, ReviewableList, ReviewList, SellerOrderDetail, SellerReturnDto, SellerReviewList } from "@repo/contracts";

/**
 * Phase 6: cancelling after payment, returns and refunds, the store ledger and reviews.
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

async function sellerOf(storeSlug: string, tag: string) {
  const { client, email } = await verifiedClient(tag);
  const { id: userId } = await one<{ id: string }>(sql`update "user" set role = 'seller' where email = ${email} returning id`);
  const { id: storeId } = await one<{ id: string }>(sql`select id from stores where slug = ${storeSlug}`);
  await db.execute(sql`insert into store_members (store_id, user_id, role) values (${storeId}, ${userId}, 'owner')`);
  return { client, email, storeId };
}

const variantOf = (storeId: string, offset = 0) =>
  one<{ id: string; price: number; productId: string }>(sql`
    select pv.id, pv.price_amount as price, pv.product_id as "productId" from product_variants pv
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

async function order(c: Client, variantId: string, quantity = 1) {
  const session = (await c.request("POST", "/api/checkout/sessions", { source: "buy_now", variantId, quantity })).body.id as string;
  const placed = await c.request("POST", "/api/orders", { sessionId: session }, { "idempotency-key": crypto.randomUUID() });
  expect(placed.status).toBe(200);
  const { orderId } = placed.body as PlaceOrderResponse;
  await webhookPaid(orderId);
  const { id: soId } = await one<{ id: string }>(sql`select id from seller_orders where order_id = ${orderId}`);
  return { orderId, soId };
}

async function shipAndReceive(shop: Client, me: Client, orderId: string, soId: string) {
  expect((await shop.request("POST", `/api/seller/orders/${soId}/pack`)).status).toBe(200);
  expect((await shop.request("POST", `/api/seller/orders/${soId}/ship`, { carrier: "kerry", trackingNumber: "KER123456789" })).status).toBe(200);
  expect((await me.request("POST", `/api/orders/${orderId}/seller-orders/${soId}/received`)).status).toBe(200);
}

const onHand = async (variantId: string) => (await one<{ n: number }>(sql`select on_hand as n from inventory where variant_id = ${variantId}`)).n;

/** Ledger total of a store part per type. */
const ledgerOf = async (soId: string) =>
  Object.fromEntries(
    (await rows<{ type: string; bucket: string; sum: number }>(sql`
      select type, bucket, sum(amount)::int as sum from seller_ledger_entries where seller_order_id = ${soId} group by type, bucket`)).map((r) => [
      `${r.type}:${r.bucket}`,
      r.sum,
    ]),
  );

/** Every store part: ledger sum = total − fee − refunds + fee given back; refunds never exceed the payment. */
async function invariants() {
  const ledgerBad = await rows(sql`
    select so.id from seller_orders so join orders o on o.id = so.order_id where o.paid_at is not null and
      (select coalesce(sum(amount), 0) from seller_ledger_entries e where e.seller_order_id = so.id) <>
      so.total_amount - so.commission_amount
      - (select coalesce(sum(amount), 0) from refunds r where r.seller_order_id = so.id and r.status = 'succeeded')
      + (select coalesce(sum(amount), 0) from seller_ledger_entries e where e.seller_order_id = so.id and e.type = 'commission_reversal')`);
  expect(ledgerBad).toEqual([]);
  const over = await rows(sql`
    select p.id from payments p where p.amount < (select coalesce(sum(amount), 0) from refunds r where r.payment_id = p.id and r.status = 'succeeded')`);
  expect(over).toEqual([]);
  const doubleRelease = await rows(sql`select seller_order_id from seller_ledger_entries where type = 'release' group by seller_order_id having count(*) <> 2`);
  expect(doubleRelease).toEqual([]);
}

async function internal(path: string, secret = env.INTERNAL_JOB_SECRET) {
  const body = JSON.stringify({});
  const res = await app.handle(
    new Request(`${ORIGIN}/api/internal/jobs/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", [SIGNATURE_HEADER]: signWebhook(secret, body) },
      body,
    }),
  );
  return { status: res.status, body: (await res.json()) as { released?: number } };
}

describe.skipIf(!enabled)("cancel after payment", () => {
  test("paying books the sale and the fee; the buyer cancels before packing and gets everything back", async () => {
    const shop = await sellerOf("baan-suk", "as-cancel-owner");
    const v = await variantOf(shop.storeId);
    const { client: me, email } = await buyer("as-cancel-buyer");
    const before = await onHand(v.id);
    const { orderId, soId } = await order(me, v.id, 2);

    const so = await one<{ total: number; items: number; fee: number; bps: number }>(sql`
      select total_amount as total, subtotal_amount - discount_amount as items, commission_amount as fee, commission_bps as bps from seller_orders where id = ${soId}`);
    expect(so.bps).toBe(env.COMMISSION_RATE_BPS);
    expect(so.fee).toBe(Math.round((so.items * so.bps) / 10000));
    expect(await ledgerOf(soId)).toEqual({ "sale:pending": so.total, "commission:pending": -so.fee });
    const sold = await one<{ n: number }>(sql`select sold_count as n from products where id = ${v.productId}`);

    let mine = (await me.request("GET", `/api/orders/${orderId}`)).body as OrderDetailDto;
    expect(mine.sellerOrders[0]).toMatchObject({ canCancel: true, canReturn: false, cancellation: null });

    // Someone else cannot; a reason is required
    const other = await buyer("as-cancel-other");
    expect((await other.client.request("POST", `/api/orders/${orderId}/seller-orders/${soId}/cancel`, { reason: "ไม่ต้องการแล้ว" })).status).toBe(404);
    expect((await me.request("POST", `/api/orders/${orderId}/seller-orders/${soId}/cancel`, { reason: "" })).status).toBe(422);

    mine = (await me.request("POST", `/api/orders/${orderId}/seller-orders/${soId}/cancel`, { reason: "สั่งผิด" })).body as OrderDetailDto;
    expect(mine.status).toBe("cancelled");
    expect(mine.cancelReason).toBe("cancelled_after_payment");
    expect(mine.sellerOrders[0]).toMatchObject({ fulfillmentStatus: "cancelled", canCancel: false, cancellation: { by: "customer", reason: "สั่งผิด" } });
    expect(mine.sellerOrders[0]!.refunded.amount).toBe(so.total);
    expect(mine.payment).toMatchObject({ status: "refunded", refunded: { amount: so.total } });
    expect(await onHand(v.id)).toBe(before);
    expect((await one<{ n: number }>(sql`select sold_count as n from products where id = ${v.productId}`)).n).toBe(sold.n - 2);
    const l = await ledgerOf(soId);
    expect(l["refund:pending"]).toBe(-so.total);
    expect(l["commission_reversal:pending"]).toBe(so.fee);
    expect(Object.values(l).reduce((a, n) => a + n, 0)).toBe(0);
    expect((await one<{ n: number }>(sql`select count(*)::int as n from inventory_movements where order_id = ${orderId} and reason = 'cancel'`)).n).toBe(1);

    // Again: wrong state; the store sees it in the cancelled tab with a notice
    expect((await me.request("POST", `/api/orders/${orderId}/seller-orders/${soId}/cancel`, { reason: "สั่งผิด" })).status).toBe(409);
    const tab = (await shop.client.request("GET", "/api/seller/orders?tab=cancelled")).body;
    expect(tab.items.map((i: { id: string }) => i.id)).toContain(soId);
    const bell = (await shop.client.request("GET", "/api/notifications")).body;
    expect(bell.items.some((n: { type: string }) => n.type === "order.cancelled")).toBe(true);
    const mail = await one<{ n: number }>(sql`select count(*)::int as n from outbox_events where payload->>'to' = ${email} and payload->>'subject' like '%ยกเลิก%'`);
    expect(mail.n).toBe(1);
    await invariants();
  });

  test("the buyer cannot cancel once packed; the store can until it ships", async () => {
    const shop = await sellerOf("baan-suk", "as-scancel-owner");
    const v = await variantOf(shop.storeId, 1);
    const { client: me } = await buyer("as-scancel-buyer");
    const a = await order(me, v.id);
    expect((await shop.client.request("POST", `/api/seller/orders/${a.soId}/pack`)).status).toBe(200);
    expect((await me.request("POST", `/api/orders/${a.orderId}/seller-orders/${a.soId}/cancel`, { reason: "สั่งผิด" })).status).toBe(409);
    const detail = (await shop.client.request("POST", `/api/seller/orders/${a.soId}/cancel`, { reason: "สินค้าเสียหาย" })).body as SellerOrderDetail;
    expect(detail).toMatchObject({ fulfillmentStatus: "cancelled", canCancel: false, cancellation: { by: "seller", reason: "สินค้าเสียหาย" } });
    expect(detail.refunded.amount).toBe(detail.totals.total.amount);

    const b = await order(me, v.id);
    expect((await shop.client.request("POST", `/api/seller/orders/${b.soId}/pack`)).status).toBe(200);
    expect((await shop.client.request("POST", `/api/seller/orders/${b.soId}/ship`, { carrier: "kerry", trackingNumber: "KER123456789" })).status).toBe(200);
    expect((await shop.client.request("POST", `/api/seller/orders/${b.soId}/cancel`, { reason: "สินค้าเสียหาย" })).status).toBe(409);
    await invariants();
  });
});

describe.skipIf(!enabled)("returns", () => {
  test("ask → approve → ship back → receive refunds part of the money and the fee in proportion", async () => {
    const shop = await sellerOf("gadget-hub", "as-ret-owner");
    const rival = await sellerOf("baan-suk", "as-ret-rival");
    const v = await variantOf(shop.storeId);
    const { client: me, email } = await buyer("as-ret-buyer");
    const { orderId, soId } = await order(me, v.id, 3);
    const itemId = (await one<{ id: string }>(sql`select id from order_items where seller_order_id = ${soId}`)).id;

    // Not delivered yet
    const ask = (quantity: number) =>
      me.request("POST", `/api/orders/${orderId}/seller-orders/${soId}/returns`, { items: [{ orderItemId: itemId, quantity }], reason: "damaged", note: "กล่องบุบ" });
    expect((await ask(1)).status).toBe(409);
    await shipAndReceive(shop.client, me, orderId, soId);
    let mine = (await me.request("GET", `/api/orders/${orderId}`)).body as OrderDetailDto;
    expect(mine.sellerOrders[0]).toMatchObject({ canReturn: true, lines: { [itemId]: { returnable: 3, canReview: true } } });
    expect(mine.sellerOrders[0]!.returnWindowEndsAt).not.toBeNull();

    expect((await ask(4)).status).toBe(409);
    expect((await me.request("POST", `/api/orders/${orderId}/seller-orders/${soId}/returns`, { items: [{ orderItemId: crypto.randomUUID(), quantity: 1 }], reason: "damaged", note: "" })).status).toBe(422);
    mine = (await ask(1)).body as OrderDetailDto;
    const ret = mine.sellerOrders[0]!.returns[0]!;
    expect(ret).toMatchObject({ status: "requested", reason: "damaged", items: [{ orderItemId: itemId, quantity: 1 }] });
    expect(mine.sellerOrders[0]).toMatchObject({ canReturn: false, lines: { [itemId]: { returnable: 2 } } });
    expect((await ask(1)).body).toEqual({ error: "return_open" });

    // The store: its own returns only; steps in order
    expect((await rival.client.request("GET", `/api/seller/returns/${ret.id}`)).status).toBe(404);
    const list = (await shop.client.request("GET", "/api/seller/returns?tab=requested")).body;
    expect(list.items.map((r: { id: string }) => r.id)).toContain(ret.id);
    expect(list.counts.requested).toBeGreaterThanOrEqual(1);
    expect((await shop.client.request("POST", `/api/seller/returns/${ret.id}/receive`, { restock: true })).status).toBe(409);
    let r = (await shop.client.request("POST", `/api/seller/returns/${ret.id}/approve`)).body as SellerReturnDto;
    expect(r.status).toBe("approved");

    // The buyer ships it back
    expect((await me.request("POST", `/api/returns/${ret.id}/ship-back`, { carrier: "flash", trackingNumber: "x" })).status).toBe(422);
    mine = (await me.request("POST", `/api/returns/${ret.id}/ship-back`, { carrier: "flash", trackingNumber: "TH0123456789" })).body as OrderDetailDto;
    expect(mine.sellerOrders[0]!.returns[0]).toMatchObject({ status: "shipped_back", returnTracking: "TH0123456789" });
    expect((await me.request("POST", `/api/returns/${ret.id}/cancel`)).status).toBe(409);

    const stock = await onHand(v.id);
    const so = await one<{ total: number; fee: number; items: number }>(sql`select total_amount as total, commission_amount as fee, subtotal_amount - discount_amount as items from seller_orders where id = ${soId}`);
    r = (await shop.client.request("POST", `/api/seller/returns/${ret.id}/receive`, { restock: true })).body as SellerReturnDto;
    expect(r).toMatchObject({ status: "refunded", restocked: true });
    expect(await onHand(v.id)).toBe(stock + 1);
    mine = (await me.request("GET", `/api/orders/${orderId}`)).body as OrderDetailDto;
    expect(mine.payment!.status).toBe("partially_refunded");
    expect(mine.sellerOrders[0]!.refunded.amount).toBe(r.refund.amount);
    const l = await ledgerOf(soId);
    expect(l["refund:pending"]).toBe(-r.refund.amount);
    expect(l["commission_reversal:pending"]).toBe(Math.round((so.fee * r.refund.amount) / so.items));
    const mail = await one<{ n: number }>(sql`select count(*)::int as n from outbox_events where payload->>'to' = ${email} and payload->>'subject' like '%คืนเงิน%'`);
    expect(mail.n).toBe(1);

    // A second return of the rest gives back exactly what is left of the line and the whole fee
    mine = (await ask(2)).body as OrderDetailDto;
    const ret2 = mine.sellerOrders[0]!.returns.find((x) => x.status === "requested")!;
    await shop.client.request("POST", `/api/seller/returns/${ret2.id}/approve`);
    await me.request("POST", `/api/returns/${ret2.id}/ship-back`, { carrier: "flash", trackingNumber: "TH0123456790" });
    await shop.client.request("POST", `/api/seller/returns/${ret2.id}/receive`, { restock: false });
    const all = await ledgerOf(soId);
    expect(-(all["refund:pending"] ?? 0)).toBe(so.items);
    expect(all["commission_reversal:pending"]).toBe(so.fee);
    mine = (await me.request("GET", `/api/orders/${orderId}`)).body as OrderDetailDto;
    expect(mine.sellerOrders[0]).toMatchObject({ canReturn: false, lines: { [itemId]: { returnable: 0 } } });
    await invariants();
  });

  test("the window closes 7 days after delivery; a rejected request frees the part", async () => {
    const shop = await sellerOf("gadget-hub", "as-win-owner");
    const v = await variantOf(shop.storeId, 1);
    const { client: me } = await buyer("as-win-buyer");
    const { orderId, soId } = await order(me, v.id);
    await shipAndReceive(shop.client, me, orderId, soId);
    const itemId = (await one<{ id: string }>(sql`select id from order_items where seller_order_id = ${soId}`)).id;
    const ask = () => me.request("POST", `/api/orders/${orderId}/seller-orders/${soId}/returns`, { items: [{ orderItemId: itemId, quantity: 1 }], reason: "changed_mind", note: "" });

    const ret = ((await ask()).body as OrderDetailDto).sellerOrders[0]!.returns[0]!;
    expect((await shop.client.request("POST", `/api/seller/returns/${ret.id}/reject`, { reason: "สินค้าใช้แล้ว" })).body).toMatchObject({ status: "rejected", rejectReason: "สินค้าใช้แล้ว" });
    expect((await ask()).status).toBe(200);

    await db.execute(sql`update seller_orders set delivered_at = now() - interval '8 days' where id = ${soId}`);
    const open = ((await me.request("GET", `/api/orders/${orderId}`)).body as OrderDetailDto).sellerOrders[0]!.returns.find((x) => x.status === "requested")!;
    await me.request("POST", `/api/returns/${open.id}/cancel`);
    expect((await ask()).body).toEqual({ error: "return_window_closed" });
  });
});

describe.skipIf(!enabled)("ledger release", () => {
  test("money moves to available once the window has passed with no open return, once only", async () => {
    const shop = await sellerOf("baan-suk", "as-rel-owner");
    const v = await variantOf(shop.storeId, 2);
    const { client: me } = await buyer("as-rel-buyer");
    const a = await order(me, v.id);
    const b = await order(me, v.id);
    await shipAndReceive(shop.client, me, a.orderId, a.soId);
    await shipAndReceive(shop.client, me, b.orderId, b.soId);
    const itemB = (await one<{ id: string }>(sql`select id from order_items where seller_order_id = ${b.soId}`)).id;
    await me.request("POST", `/api/orders/${b.orderId}/seller-orders/${b.soId}/returns`, { items: [{ orderItemId: itemB, quantity: 1 }], reason: "other", note: "" });
    await db.execute(sql`update seller_orders set delivered_at = now() - interval '8 days' where id in (${a.soId}, ${b.soId})`);

    const before = (await shop.client.request("GET", "/api/seller/finance/summary")).body as FinanceSummary;
    expect((await internal("ledger-release", "wrong-secret")).status).toBe(401);
    const run = await internal("ledger-release");
    expect(run.status).toBe(200);
    expect(run.body.released).toBeGreaterThanOrEqual(1);
    const net = await one<{ n: number }>(sql`select total_amount - commission_amount as n from seller_orders where id = ${a.soId}`);
    expect(await ledgerOf(a.soId)).toMatchObject({ "release:pending": -net.n, "release:available": net.n });
    expect((await one<{ r: string | null }>(sql`select released_at as r from seller_orders where id = ${b.soId}`)).r).toBeNull();

    const after = (await shop.client.request("GET", "/api/seller/finance/summary")).body as FinanceSummary;
    expect(after.available.amount - before.available.amount).toBe(net.n);
    expect(before.pending.amount - after.pending.amount).toBe(net.n);
    expect(after.commissionRate).toBe(env.COMMISSION_RATE_BPS / 100);

    await internal("ledger-release");
    await invariants();

    const entries = (await shop.client.request("GET", "/api/seller/finance/entries")).body;
    expect(entries.items.some((e: { type: string }) => e.type === "release")).toBe(true);
    const csv = await shop.client.request("GET", "/api/seller/finance/report.csv");
    expect(csv.headers.get("content-type")).toContain("text/csv");
  });
});

describe.skipIf(!enabled)("reviews", () => {
  test("only a buyer who received the item reviews it, once; the rating follows; the store replies once", async () => {
    const shop = await sellerOf("baan-suk", "as-rev-owner");
    const v = await variantOf(shop.storeId, 3);
    const { slug } = await one<{ slug: string }>(sql`select slug from products where id = ${v.productId}`);
    const { client: me } = await buyer("as-rev-buyer");
    const { orderId, soId } = await order(me, v.id);
    const itemId = (await one<{ id: string }>(sql`select id from order_items where seller_order_id = ${soId}`)).id;

    expect((await me.request("POST", "/api/reviews", { orderItemId: itemId, rating: 4, body: "ดี" })).body).toEqual({ error: "not_delivered" });
    await shipAndReceive(shop.client, me, orderId, soId);
    const other = await buyer("as-rev-other");
    expect((await other.client.request("POST", "/api/reviews", { orderItemId: itemId, rating: 1, body: "" })).status).toBe(404);
    expect((await me.request("POST", "/api/reviews", { orderItemId: itemId, rating: 6, body: "" })).status).toBe(422);

    const before = await one<{ avg: number; n: number }>(sql`select rating_avg as avg, rating_count as n from products where id = ${v.productId}`);
    let mine = (await me.request("POST", "/api/reviews", { orderItemId: itemId, rating: 4, body: "ของดี ส่งไว" })).body as ReviewableList;
    const reviewId = mine.items.find((i) => i.orderItemId === itemId)!.review!.id;
    expect((await me.request("POST", "/api/reviews", { orderItemId: itemId, rating: 5, body: "" })).body).toEqual({ error: "already_reviewed" });

    const check = async () => {
      const p = await one<{ avg: number; n: number }>(sql`select rating_avg as avg, rating_count as n from products where id = ${v.productId}`);
      const s = await one<{ avg: number; n: number }>(sql`
        select coalesce(round(avg(rating) * 100), 0)::int as avg, count(*)::int as n from reviews where product_id = ${v.productId} and status = 'visible'`);
      expect(p).toEqual(s);
      return p;
    };
    expect((await check()).n).toBe(before.n + 1);
    mine = (await me.request("PATCH", `/api/reviews/${reviewId}`, { rating: 2, body: "แก้ไข" })).body as ReviewableList;
    expect(mine.items.find((i) => i.orderItemId === itemId)!.review).toMatchObject({ rating: 2, body: "แก้ไข" });
    await check();
    expect((await other.client.request("PATCH", `/api/reviews/${reviewId}`, { rating: 5, body: "" })).status).toBe(404);

    const pub = (await new (await import("../../testing/client")).Client().request("GET", `/api/catalog/products/${slug}/reviews`)).body as ReviewList;
    expect(pub.items.find((r) => r.id === reviewId)).toMatchObject({ rating: 2, body: "แก้ไข", edited: true, sellerReply: null });
    expect(pub.summary.histogram.reduce((a, n) => a + n, 0)).toBe(pub.summary.count);

    const sellerList = (await shop.client.request("GET", "/api/seller/reviews?unanswered=true")).body as SellerReviewList;
    expect(sellerList.items.map((r) => r.id)).toContain(reviewId);
    expect((await shop.client.request("POST", `/api/seller/reviews/${reviewId}/reply`, { reply: "ขอบคุณครับ" })).status).toBe(200);
    expect((await shop.client.request("POST", `/api/seller/reviews/${reviewId}/reply`, { reply: "อีกครั้ง" })).body).toEqual({ error: "already_replied" });
    const rival = await sellerOf("gadget-hub", "as-rev-rival");
    expect((await rival.client.request("POST", `/api/seller/reviews/${reviewId}/reply`, { reply: "x" })).status).toBe(404);
  });
});
