import { afterAll, describe, expect, test } from "bun:test";
import type { AdminOrderDetail, AdminProductList, AdminReturnList, AdminStoreDetail, AdminUserDetail, AuditList, Dashboard, PlaceOrderResponse, QueueOverview } from "@repo/contracts";

/**
 * Phase 7A: admin review of products, stores and payouts, users, read-only order views,
 * overdue returns, review hiding, audit log and queues.
 * Runs only through `bun run test:integration` (fresh seeded DB).
 */
const enabled = process.env.INTEGRATION_DB === "1";
const { db, sql } = enabled ? { ...(await import("@repo/db")), ...(await import("drizzle-orm")) } : ({} as never);
const { Client, ORIGIN, PASSWORD, verifiedClient } = enabled ? await import("../../testing/client") : ({} as typeof import("../../testing/client"));
const { app } = enabled ? await import("../../app") : ({} as never);
const { env } = enabled ? await import("../../env") : ({} as never);
const { releaseDue } = enabled ? await import("../ledger/release") : ({} as never);
const { signWebhook, mockWebhookBody, SIGNATURE_HEADER } = await import("@repo/queue");
type C = InstanceType<typeof Client>;

const d = enabled ? describe : describe.skip;
const rows = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)) as unknown as T[];
const one = async <T>(q: ReturnType<typeof sql>) => (await rows<T>(q))[0]!;
const rand = () => Math.random().toString(36).slice(2, 8);

async function admin() {
  const { client, email } = await verifiedClient("admin7");
  const { id } = await one<{ id: string }>(sql`update "user" set role = 'admin' where email = ${email} returning id`);
  return { client, id };
}

/** A store of its own (so suspending it touches no other test) with one product in the given status. */
async function freshShop(productStatus: "draft" | "active" = "active") {
  const { client, email } = await verifiedClient("shop7");
  const { id: userId } = await one<{ id: string }>(sql`update "user" set role = 'seller' where email = ${email} returning id`);
  const tag = rand();
  const { id: storeId } = await one<{ id: string }>(sql`
    insert into stores (slug, name, owner_user_id) values (${`it7-${tag}`}, ${`ร้านแอดมิน ${tag}`}, ${userId}) returning id`);
  await db.execute(sql`insert into store_members (store_id, user_id, role) values (${storeId}, ${userId}, 'owner')`);
  const title = `Admin7 Product ${tag}`;
  const { id: productId, slug } = await one<{ id: string; slug: string }>(sql`
    insert into products (store_id, category_id, slug, title, status, search_text)
    values (${storeId}, (select id from categories where slug = 'running'), ${`admin7-${tag}`}, ${title}, ${productStatus}, ${title.toLowerCase()})
    returning id, slug`);
  const { id: variantId } = await one<{ id: string }>(sql`
    insert into product_variants (product_id, sku, price_amount, is_default) values (${productId}, ${`A7-${tag}`.toUpperCase()}, 50000, true) returning id`);
  await db.execute(sql`insert into inventory (variant_id, on_hand) values (${variantId}, 50)`);
  const { id: mediaId } = await one<{ id: string }>(sql`
    insert into media_assets (storage_key, content_type, size_bytes, status, store_id) values (${`public/it7/${tag}.png`}, 'image/png', 100, 'ready', ${storeId}) returning id`);
  await db.execute(sql`insert into product_images (product_id, media_asset_id) values (${productId}, ${mediaId})`);
  return { client, userId, storeId, productId, slug, title, variantId };
}

async function buyer() {
  const { client, email } = await verifiedClient("buyer7");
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

async function paidOrder(c: C, variantId: string, quantity = 1) {
  const session = (await c.request("POST", "/api/checkout/sessions", { source: "buy_now", variantId, quantity })).body.id as string;
  const placed = await c.request("POST", "/api/orders", { sessionId: session }, { "idempotency-key": crypto.randomUUID() });
  expect({ status: placed.status, body: placed.body }).toMatchObject({ status: 200 });
  const { orderId } = placed.body as PlaceOrderResponse;
  const p = await one<{ ref: string; amount: number }>(sql`select provider_ref as ref, amount from payments where order_id = ${orderId}`);
  const body = mockWebhookBody({ eventId: `evt_${crypto.randomUUID()}`, providerRef: p.ref, outcome: "succeeded", amount: p.amount });
  await app.handle(
    new Request(`${ORIGIN}/api/payments/webhook/mock`, {
      method: "POST",
      headers: { "content-type": "application/json", [SIGNATURE_HEADER]: signWebhook(env.MOCK_PAYMENT_SECRET, body) },
      body,
    }),
  );
  const { id: soId } = await one<{ id: string }>(sql`select id from seller_orders where order_id = ${orderId}`);
  return { orderId, soId };
}

async function deliver(shop: C, me: C, orderId: string, soId: string) {
  expect((await shop.request("POST", `/api/seller/orders/${soId}/pack`)).status).toBe(200);
  expect((await shop.request("POST", `/api/seller/orders/${soId}/ship`, { carrier: "kerry", trackingNumber: "KER123456789" })).status).toBe(200);
  expect((await me.request("POST", `/api/orders/${orderId}/seller-orders/${soId}/received`)).status).toBe(200);
}

const audited = async (action: string, entityId: string) =>
  (await one<{ n: number }>(sql`select count(*)::int as n from audit_logs where action = ${action} and entity_id = ${entityId}`)).n;

d("admin", () => {
  // Other files count the seeded catalogue exactly: leave nothing of ours on sale
  afterAll(async () => {
    await db.execute(sql`update products set status = 'archived', reject_reason = null where store_id in (select id from stores where slug like 'it7-%')`);
  });

  test("every admin route refuses customers and sellers", async () => {
    const { client: customer } = await verifiedClient("cust7");
    const { client: seller } = await freshShop();
    const paths: [string, string][] = [
      ["GET", "/api/admin/dashboard"],
      ["GET", "/api/admin/products"],
      ["GET", "/api/admin/stores"],
      ["GET", "/api/admin/users"],
      ["GET", "/api/admin/roles"],
      ["GET", "/api/admin/orders"],
      ["GET", "/api/admin/payments"],
      ["GET", "/api/admin/refunds"],
      ["GET", "/api/admin/returns"],
      ["GET", "/api/admin/inventory/movements"],
      ["GET", "/api/admin/inventory/reservations"],
      ["GET", "/api/admin/reviews"],
      ["GET", "/api/admin/payouts"],
      ["GET", "/api/admin/audit-logs"],
      ["GET", "/api/admin/queues"],
    ];
    for (const [method, path] of paths) {
      expect({ path, status: (await customer.request(method, path)).status }).toEqual({ path, status: 403 });
      expect({ path, status: (await seller.request(method, path)).status }).toEqual({ path, status: 403 });
      expect({ path, status: (await new Client().request(method, path)).status }).toEqual({ path, status: 401 });
    }
  });

  test("products wait for review: reject with a reason, fix and resubmit, approve, take down", async () => {
    const boss = await admin();
    const shop = await freshShop("draft");
    const shopper = new Client();

    const submitted = await shop.client.request("POST", `/api/seller/products/${shop.productId}/submit`);
    expect(submitted.body.status).toBe("pending_review");
    expect((await shopper.request("GET", `/api/catalog/products/${shop.slug}`)).status).toBe(404);
    const queue = (await boss.client.request("GET", `/api/admin/products?status=pending_review&q=${encodeURIComponent(shop.title)}`)).body as AdminProductList;
    expect(queue.items.map((p) => p.id)).toEqual([shop.productId]);
    expect(queue.counts.pending_review).toBeGreaterThanOrEqual(1);
    expect((await boss.client.request("GET", `/api/admin/products/${shop.productId}`)).body.variants[0].price.amount).toBe(50000);

    expect((await boss.client.request("POST", `/api/admin/products/${shop.productId}/reject`, { reason: "" })).status).toBe(422);
    const rejected = await boss.client.request("POST", `/api/admin/products/${shop.productId}/reject`, { reason: "รูปไม่ตรงกับสินค้า" });
    expect(rejected.body.status).toBe("rejected");
    const seen = await shop.client.request("GET", `/api/seller/products/${shop.productId}`);
    expect(seen.body.rejectReason).toBe("รูปไม่ตรงกับสินค้า");
    const bell = await one<{ n: number }>(sql`select count(*)::int as n from notifications where user_id = ${shop.userId} and type = 'product.rejected'`);
    expect(bell.n).toBe(1);
    // A rejected product cannot be approved without a new submission
    expect((await boss.client.request("POST", `/api/admin/products/${shop.productId}/approve`)).body).toEqual({ error: "invalid_transition" });

    expect((await shop.client.request("POST", `/api/seller/products/${shop.productId}/submit`)).body.rejectReason).toBeNull();
    const approved = await boss.client.request("POST", `/api/admin/products/${shop.productId}/approve`);
    expect(approved.body.status).toBe("active");
    expect(approved.body.reviewedBy).not.toBeNull();
    expect((await shopper.request("GET", `/api/catalog/products/${shop.slug}`)).status).toBe(200);
    expect((await boss.client.request("POST", `/api/admin/products/${shop.productId}/approve`)).body).toEqual({ error: "already_decided" });

    // Taking a live product down removes it from carts' buyable lines
    const { client: me } = await buyer();
    expect((await me.request("POST", "/api/cart/items", { variantId: shop.variantId, quantity: 1 })).status).toBeLessThan(300);
    expect((await boss.client.request("POST", `/api/admin/products/${shop.productId}/reject`, { reason: "สินค้าต้องห้าม" })).body.status).toBe("rejected");
    expect((await shopper.request("GET", `/api/catalog/products/${shop.slug}`)).status).toBe(404);
    const cart = await me.request("GET", "/api/cart");
    const line = (cart.body.groups as { lines: { variantId: string; availability: string }[] }[]).flatMap((g) => g.lines).find((l) => l.variantId === shop.variantId);
    expect(line?.availability).toBe("unavailable");

    expect(await audited("product.reject", shop.productId)).toBe(1);
    expect(await audited("product.approve", shop.productId)).toBe(1);
    expect(await audited("product.take_down", shop.productId)).toBe(1);
    expect(await audited("product.submit", shop.productId)).toBe(2);
  });

  test("a suspended store disappears for shoppers but still ships what was paid for", async () => {
    const boss = await admin();
    const shop = await freshShop();
    const { client: me } = await buyer();
    const { orderId, soId } = await paidOrder(me, shop.variantId);

    const suspended = (await boss.client.request("POST", `/api/admin/stores/${shop.storeId}/suspend`, { reason: "เอกสารไม่ครบ" })).body as AdminStoreDetail;
    expect(suspended.status).toBe("suspended");
    expect(suspended.suspendedReason).toBe("เอกสารไม่ครบ");
    expect((await boss.client.request("POST", `/api/admin/stores/${shop.storeId}/suspend`, { reason: "ซ้ำ" })).body).toEqual({ error: "already_suspended" });
    expect((await new Client().request("GET", `/api/catalog/products/${shop.slug}`)).status).toBe(404);
    const search = await new Client().request("GET", `/api/catalog/search?q=${encodeURIComponent(shop.title)}`);
    expect(search.body.items).toHaveLength(0);
    // Catalogue changes are blocked; paid orders are not
    expect((await shop.client.request("PATCH", `/api/seller/products/${shop.productId}`, { title: "เปลี่ยนชื่อ" })).body).toEqual({ error: "store_suspended" });
    await deliver(shop.client, me, orderId, soId);
    expect((await one<{ s: string }>(sql`select fulfillment_status as s from seller_orders where id = ${soId}`)).s).toBe("delivered");

    const back = (await boss.client.request("POST", `/api/admin/stores/${shop.storeId}/reinstate`)).body as AdminStoreDetail;
    expect(back.status).toBe("active");
    expect(back.suspendedReason).toBeNull();
    expect((await new Client().request("GET", `/api/catalog/products/${shop.slug}`)).status).toBe(200);
    const types = await rows<{ type: string }>(sql`select type from notifications where user_id = ${shop.userId} and type like 'store.%' order by created_at`);
    expect(types.map((t) => t.type)).toEqual(["store.suspended", "store.reinstated"]);
    expect(await audited("store.suspend", shop.storeId)).toBe(1);
    expect(await audited("store.reinstate", shop.storeId)).toBe(1);
  });

  test("payouts take money from the available balance only, one at a time", async () => {
    const boss = await admin();
    const shop = await freshShop();
    const { client: me } = await buyer();
    const { orderId, soId } = await paidOrder(me, shop.variantId, 2);
    await deliver(shop.client, me, orderId, soId);
    expect((await boss.client.request("POST", `/api/admin/stores/${shop.storeId}/payouts`, { amount: 100, reference: "TRF-1" })).body).toEqual({
      error: "insufficient_available",
    });
    // Past the return window: the hourly job moves the money to "available"
    await db.execute(sql`update seller_orders set delivered_at = now() - interval '8 days' where id = ${soId}`);
    await releaseDue();
    const store = (await boss.client.request("GET", `/api/admin/stores/${shop.storeId}`)).body as AdminStoreDetail;
    const available = store.available.amount;
    const { net } = await one<{ net: number }>(sql`select (total_amount - commission_amount)::int as net from seller_orders where id = ${soId}`);
    expect(available).toBe(net);

    // Two payouts at once for the whole balance: exactly one succeeds
    const [a, b] = await Promise.all([
      boss.client.request("POST", `/api/admin/stores/${shop.storeId}/payouts`, { amount: available, reference: "TRF-A" }),
      boss.client.request("POST", `/api/admin/stores/${shop.storeId}/payouts`, { amount: available, reference: "TRF-B" }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const after = (await boss.client.request("GET", `/api/admin/stores/${shop.storeId}`)).body as AdminStoreDetail;
    expect(after.available.amount).toBe(0);
    expect(after.payouts).toHaveLength(1);
    expect(after.payouts[0]!.amount.amount).toBe(available);

    // The store sees it in its money page, and the ledger row points at the payout
    const summary = await shop.client.request("GET", "/api/seller/finance/summary");
    expect(summary.body.available.amount).toBe(0);
    const entry = await one<{ amount: number; payoutId: string | null }>(sql`
      select amount, payout_id as "payoutId" from seller_ledger_entries where store_id = ${shop.storeId} and type = 'payout'`);
    expect(entry.amount).toBe(-available);
    expect(entry.payoutId).toBe(after.payouts[0]!.id);
    expect((await boss.client.request("POST", `/api/admin/stores/${shop.storeId}/payouts`, { amount: 0, reference: "X" })).status).toBe(422);
    expect(await audited("payout.record", shop.storeId)).toBe(1);
  });

  test("users: change role, ban signs out everywhere, unban; never oneself", async () => {
    const boss = await admin();
    const { client: victim, email } = await verifiedClient("victim7");
    const { id } = await one<{ id: string }>(sql`select id from "user" where email = ${email}`);
    expect((await victim.request("GET", "/api/account/me")).status).toBe(200);

    expect((await boss.client.request("PATCH", `/api/admin/users/${id}/role`, { role: "seller" })).body).toEqual({ error: "no_store" });
    const promoted = (await boss.client.request("PATCH", `/api/admin/users/${id}/role`, { role: "admin" })).body as AdminUserDetail;
    expect(promoted.role).toBe("admin");
    expect((await victim.request("GET", "/api/admin/users")).status).toBe(200);
    expect(((await boss.client.request("PATCH", `/api/admin/users/${id}/role`, { role: "customer" })).body as AdminUserDetail).role).toBe("customer");
    expect((await victim.request("GET", "/api/admin/users")).status).toBe(403);

    const banned = (await boss.client.request("POST", `/api/admin/users/${id}/ban`, { reason: "สแปม" })).body as AdminUserDetail;
    expect(banned.banned).toBe(true);
    expect(banned.sessions).toBe(0);
    expect((await victim.request("GET", "/api/account/me")).status).toBe(401);
    const again = new Client();
    expect((await again.request("POST", "/api/auth/sign-in/email", { email, password: PASSWORD })).status).toBeGreaterThanOrEqual(400);

    expect(((await boss.client.request("POST", `/api/admin/users/${id}/unban`)).body as AdminUserDetail).banned).toBe(false);
    expect((await again.request("POST", "/api/auth/sign-in/email", { email, password: PASSWORD })).status).toBe(200);

    expect((await boss.client.request("POST", `/api/admin/users/${boss.id}/ban`, { reason: "ตัวเอง" })).body).toEqual({ error: "cannot_change_self" });
    expect((await boss.client.request("PATCH", `/api/admin/users/${boss.id}/role`, { role: "customer" })).body).toEqual({ error: "cannot_change_self" });
    const matrix = (await boss.client.request("GET", "/api/admin/roles")).body;
    expect(matrix.roles.find((r: { role: string }) => r.role === "customer").permissions).toEqual(["account:manage"]);
    expect(await audited("user.ban", id)).toBe(1);
    expect(await audited("user.set_role", id)).toBe(2);
  });

  test("order view: payment, store parts, ledger and history; dashboard counts it", async () => {
    const boss = await admin();
    const shop = await freshShop();
    const { client: me } = await buyer();
    const before = (await boss.client.request("GET", "/api/admin/dashboard?days=7")).body as Dashboard;
    const { orderId } = await paidOrder(me, shop.variantId);
    const number = (await one<{ n: string }>(sql`select number as n from orders where id = ${orderId}`)).n;

    const list = await boss.client.request("GET", `/api/admin/orders?q=${number}`);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].paymentStatus).toBe("succeeded");
    const detail = (await boss.client.request("GET", `/api/admin/orders/${orderId}`)).body as AdminOrderDetail;
    expect(detail.payment?.status).toBe("succeeded");
    expect(detail.payment?.events.length).toBeGreaterThanOrEqual(1);
    expect(detail.sellerOrders[0]!.ledger.map((l) => l.type).sort()).toEqual(["commission", "sale"]);
    expect(detail.sellerOrders[0]!.items[0]!.unitPrice.amount).toBe(50000);
    expect((await boss.client.request("GET", `/api/admin/orders/${crypto.randomUUID()}`)).status).toBe(404);

    const after = (await boss.client.request("GET", "/api/admin/dashboard?days=7")).body as Dashboard;
    expect(after.paidOrders).toBe(before.paidOrders + 1);
    expect(after.daily).toHaveLength(7);
    expect(after.daily.at(-1)!.orders).toBeGreaterThanOrEqual(1);
    const moves = await boss.client.request("GET", `/api/admin/inventory/movements?q=${number}`);
    expect(moves.body.items.map((m: { reason: string }) => m.reason)).toContain("sale");
  });

  test("an admin may act on a return only once the store is past its deadline", async () => {
    const boss = await admin();
    const shop = await freshShop();
    const { client: me } = await buyer();
    const { orderId, soId } = await paidOrder(me, shop.variantId, 2);
    await deliver(shop.client, me, orderId, soId);
    const { id: itemId } = await one<{ id: string }>(sql`select id from order_items where seller_order_id = ${soId}`);
    const asked = await me.request("POST", `/api/orders/${orderId}/seller-orders/${soId}/returns`, {
      reason: "damaged",
      note: "กล่องบุบ",
      items: [{ orderItemId: itemId, quantity: 1 }],
    });
    expect(asked.status).toBe(200);
    const { id: returnId } = await one<{ id: string }>(sql`select id from returns where seller_order_id = ${soId}`);

    expect((await boss.client.request("POST", `/api/admin/returns/${returnId}/approve`)).body).toEqual({ error: "not_overdue" });
    await db.execute(sql`update returns set created_at = now() - interval '4 days' where id = ${returnId}`);
    const stale = (await boss.client.request("GET", "/api/admin/returns?stale=1")).body as AdminReturnList;
    expect(stale.items.map((r) => r.id)).toContain(returnId);
    expect((await boss.client.request("POST", `/api/admin/returns/${returnId}/approve`)).status).toBe(200);
    expect((await one<{ s: string }>(sql`select status as s from returns where id = ${returnId}`)).s).toBe("approved");
    const approvals = await rows<{ actorId: string }>(sql`select actor_id as "actorId" from audit_logs where entity = 'return' and entity_id = ${returnId} and action like '%approve%'`);
    expect(approvals.map((a) => a.actorId)).toEqual([boss.id]);
  });

  test("hiding a review takes it out of the rating; showing it puts it back", async () => {
    const boss = await admin();
    const shop = await freshShop();
    const { client: me } = await buyer();
    const { orderId, soId } = await paidOrder(me, shop.variantId);
    await deliver(shop.client, me, orderId, soId);
    const { id: itemId } = await one<{ id: string }>(sql`select id from order_items where seller_order_id = ${soId}`);
    expect((await me.request("POST", "/api/reviews", { orderItemId: itemId, rating: 2, body: "คำหยาบ" })).status).toBeLessThan(300);
    const { id: reviewId } = await one<{ id: string }>(sql`select id from reviews where order_item_id = ${itemId}`);
    const rating = () => one<{ avg: number; n: number }>(sql`select rating_avg as avg, rating_count as n from products where id = ${shop.productId}`);
    expect(await rating()).toEqual({ avg: 200, n: 1 });

    expect((await boss.client.request("POST", `/api/admin/reviews/${reviewId}/hide`, { reason: "ภาษาไม่สุภาพ" })).status).toBe(200);
    expect(await rating()).toEqual({ avg: 0, n: 0 });
    expect((await new Client().request("GET", `/api/catalog/products/${shop.slug}/reviews`)).body.items).toHaveLength(0);
    expect((await boss.client.request("POST", `/api/admin/reviews/${reviewId}/hide`, { reason: "ซ้ำ" })).body).toEqual({ error: "already_hidden" });
    const hidden = await boss.client.request("GET", `/api/admin/reviews?status=hidden&q=${encodeURIComponent(shop.title)}`);
    expect(hidden.body.items[0].hiddenReason).toBe("ภาษาไม่สุภาพ");

    expect((await boss.client.request("POST", `/api/admin/reviews/${reviewId}/unhide`)).status).toBe(200);
    expect(await rating()).toEqual({ avg: 200, n: 1 });
  });

  test("audit log pages by cursor and filters; queues report health", async () => {
    const boss = await admin();
    const first = (await boss.client.request("GET", "/api/admin/audit-logs?action=product.")).body as AuditList;
    expect(first.items.every((e) => e.action.startsWith("product."))).toBe(true);
    // More than one page, all at the same instant: the cursor must break ties by id and skip nothing
    const tag = `paging-${rand()}`;
    await db.execute(sql`insert into audit_logs (actor_type, action, entity, entity_id) select 'system', 'test.paging', ${tag}, g::text from generate_series(1, 60) g`);
    const all = (await boss.client.request("GET", `/api/admin/audit-logs?entity=${tag}`)).body as AuditList;
    expect(all.items.length).toBe(50);
    expect(all.nextCursor).not.toBeNull();
    const next = (await boss.client.request("GET", `/api/admin/audit-logs?entity=${tag}&cursor=${all.nextCursor}`)).body as AuditList;
    expect(next.nextCursor).toBeNull();
    expect(new Set([...all.items, ...next.items].map((e) => e.entityId)).size).toBe(60);
    expect(((await boss.client.request("GET", "/api/admin/audit-logs")).body as AuditList).nextCursor).not.toBeNull();
    expect((await boss.client.request("GET", "/api/admin/audit-logs?cursor=garbage")).status).toBe(200);

    const queues = (await boss.client.request("GET", "/api/admin/queues")).body as QueueOverview;
    expect(queues.queues.map((q) => q.name).sort()).toEqual(["email", "imports", "maintenance", "media", "payments"]);
    expect((await boss.client.request("GET", "/api/admin/queues/nope/failed")).status).toBe(404);
    expect((await boss.client.request("POST", "/api/admin/queues/email/jobs/does-not-exist/retry")).status).toBe(404);
  });
});
