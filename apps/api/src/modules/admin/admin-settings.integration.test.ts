import { afterAll, describe, expect, test } from "bun:test";
import type { AdminAttributeList, AdminBanner, AdminCategory, AdminCoupon, AdminFlashDeal, AdminHome, AdminShippingList, CartDto, CheckoutDto, HomeResponse, PlaceOrderResponse } from "@repo/contracts";

/**
 * Phase 7B: catalog set-up, home page, flash deals, store coupon oversight, platform fee,
 * default shipping and CSV reports. Runs only through `bun run test:integration`.
 * Shared settings (home sections, fee, shipping) are put back after each test.
 */
const enabled = process.env.INTEGRATION_DB === "1";
const { db, sql } = enabled ? { ...(await import("@repo/db")), ...(await import("drizzle-orm")) } : ({} as never);
const { Client, ORIGIN, verifiedClient } = enabled ? await import("../../testing/client") : ({} as typeof import("../../testing/client"));
const { app } = enabled ? await import("../../app") : ({} as never);
const { env } = enabled ? await import("../../env") : ({} as never);
const { signWebhook, mockWebhookBody, SIGNATURE_HEADER } = await import("@repo/queue");
type C = InstanceType<typeof Client>;

const d = enabled ? describe : describe.skip;
const rows = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)) as unknown as T[];
const one = async <T>(q: ReturnType<typeof sql>) => (await rows<T>(q))[0]!;
const rand = () => Math.random().toString(36).slice(2, 8);
const minutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

async function admin() {
  const { client, email } = await verifiedClient("admin7b");
  const { id } = await one<{ id: string }>(sql`update "user" set role = 'admin' where email = ${email} returning id`);
  return { client, id };
}

/** A store of its own with one active product (price 500 ฿, 50 in stock). */
async function freshShop() {
  const { client, email } = await verifiedClient("shop7b");
  const { id: userId } = await one<{ id: string }>(sql`update "user" set role = 'seller' where email = ${email} returning id`);
  const tag = rand();
  const { id: storeId } = await one<{ id: string }>(sql`
    insert into stores (slug, name, owner_user_id) values (${`it7b-${tag}`}, ${`ร้านตั้งค่า ${tag}`}, ${userId}) returning id`);
  await db.execute(sql`insert into store_members (store_id, user_id, role) values (${storeId}, ${userId}, 'owner')`);
  const title = `Admin7B Product ${tag}`;
  const { id: productId } = await one<{ id: string }>(sql`
    insert into products (store_id, category_id, slug, title, status, search_text)
    values (${storeId}, (select id from categories where slug = 'running'), ${`admin7b-${tag}`}, ${title}, 'active', ${title.toLowerCase()})
    returning id`);
  const sku = `B7-${tag}`.toUpperCase();
  const { id: variantId } = await one<{ id: string }>(sql`
    insert into product_variants (product_id, sku, price_amount, is_default) values (${productId}, ${sku}, 50000, true) returning id`);
  await db.execute(sql`insert into inventory (variant_id, on_hand) values (${variantId}, 50)`);
  const { id: mediaId } = await one<{ id: string }>(sql`
    insert into media_assets (storage_key, content_type, size_bytes, status, store_id) values (${`public/it7b/${tag}.png`}, 'image/png', 100, 'ready', ${storeId}) returning id`);
  await db.execute(sql`insert into product_images (product_id, media_asset_id) values (${productId}, ${mediaId})`);
  return { client, userId, storeId, productId, variantId, sku, title };
}

async function buyer() {
  const { client } = await verifiedClient("buyer7b");
  const res = await client.request("POST", "/api/account/addresses", {
    recipientName: "ผู้ซื้อ ตั้งค่า",
    phone: "0812345678",
    line1: "1 ถนนพระราม 4",
    subdistrictId: 100402,
    postalCode: "10500",
    isDefault: true,
  });
  expect(res.status).toBe(201);
  return client;
}

async function paidOrder(c: C, variantId: string) {
  const session = (await c.request("POST", "/api/checkout/sessions", { source: "buy_now", variantId, quantity: 1 })).body.id as string;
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
  return orderId;
}

const audited = async (action: string, entityId: string) =>
  (await one<{ n: number }>(sql`select count(*)::int as n from audit_logs where action = ${action} and entity_id = ${entityId}`)).n;
const notified = async (storeUserId: string, type: string) =>
  (await one<{ n: number }>(sql`select count(*)::int as n from notifications where user_id = ${storeUserId} and type = ${type}`)).n;
const unitPrice = async (c: C, variantId: string) => {
  const cart = (await c.request("GET", "/api/cart")).body as CartDto;
  return cart.groups.flatMap((g) => g.lines).find((l) => l.variantId === variantId)!.unitPrice.amount;
};
const home = async () => (await new Client().request("GET", "/api/catalog/home")).body as HomeResponse;
const bangkokToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

d("admin set-up", () => {
  // Other files count the seeded catalogue exactly: leave nothing of ours on sale or on the home page
  afterAll(async () => {
    await db.execute(sql`update products set status = 'archived', is_featured = false where store_id in (select id from stores where slug like 'it7b-%')`);
    await db.execute(sql`delete from categories where slug like 'it7b-%'`);
    await db.execute(sql`delete from home_sections`);
    await db.execute(sql`delete from platform_settings`);
  });

  test("every set-up route refuses customers and sellers", async () => {
    const { client: customer } = await verifiedClient("cust7b");
    const { client: seller } = await freshShop();
    const id = crypto.randomUUID();
    const sections = ["banners", "categories", "flash_deals", "featured", "best_sellers", "new_arrivals"].map((key) => ({ key, enabled: true }));
    // Valid bodies, so the permission check (not body validation) answers
    const paths: [string, string, unknown?][] = [
      ["GET", "/api/admin/categories"],
      ["POST", "/api/admin/categories", { slug: "it7b-nope", nameTh: "ไม่", nameEn: "No" }],
      ["DELETE", `/api/admin/categories/${id}`],
      ["GET", "/api/admin/brands"],
      ["GET", "/api/admin/attributes"],
      ["GET", "/api/admin/home"],
      ["PUT", "/api/admin/home/sections", { items: sections }],
      ["PUT", `/api/admin/products/${id}/featured`, { featured: true }],
      ["POST", "/api/admin/uploads/presign", { filename: "a.png", contentType: "image/png", size: 10 }],
      ["GET", "/api/admin/banners"],
      ["GET", "/api/admin/flash-deals"],
      ["POST", `/api/admin/flash-deals/${id}/end`],
      ["GET", "/api/admin/coupons"],
      ["POST", `/api/admin/coupons/${id}/disable`, { reason: "ทดสอบสิทธิ์" }],
      ["GET", "/api/admin/settings"],
      ["PUT", "/api/admin/settings", { commissionBps: 500 }],
      ["GET", "/api/admin/shipping-methods"],
      ["GET", "/api/admin/reports/orders?from=2026-01-01&to=2026-01-31"],
      ["GET", "/api/admin/reports/finance/payments?from=2026-01-01&to=2026-01-31"],
    ];
    for (const [method, path, body] of paths) {
      expect({ path, status: (await customer.request(method, path, body)).status }).toEqual({ path, status: 403 });
      expect({ path, status: (await seller.request(method, path, body)).status }).toEqual({ path, status: 403 });
    }
  });

  test("categories: create, unique slug, two levels, popular on the home page, delete only when unused", async () => {
    const { client: a, id: adminId } = await admin();
    const tag = rand();
    const top = await a.request("POST", "/api/admin/categories", { slug: `it7b-${tag}`, nameTh: "หมวดทดสอบ", nameEn: "Test category" });
    expect(top.status).toBe(200);
    const parent = top.body as AdminCategory;
    expect((await a.request("POST", "/api/admin/categories", { slug: `it7b-${tag}`, nameTh: "ซ้ำ", nameEn: "Dup" })).body.error).toBe("taken");
    expect((await a.request("POST", "/api/admin/categories", { slug: "Bad Slug", nameTh: "x", nameEn: "x" })).status).toBe(422);

    const child = (await a.request("POST", "/api/admin/categories", { slug: `it7b-${tag}-sub`, nameTh: "ย่อย", nameEn: "Sub", parentId: parent.id })).body as AdminCategory;
    expect(child.parentId).toBe(parent.id);
    // A child cannot have children, and a parent with children cannot move under another
    expect((await a.request("POST", "/api/admin/categories", { slug: `it7b-${tag}-deep`, nameTh: "ลึก", nameEn: "Deep", parentId: child.id })).body.error).toBe("too_deep");
    const running = await one<{ id: string }>(sql`select id from categories where slug = 'running'`);
    expect((await a.request("PATCH", `/api/admin/categories/${parent.id}`, { parentId: running.id })).body.error).toBe("too_deep");

    // Marked popular → the home page shows only popular categories, with children
    expect((await a.request("PATCH", `/api/admin/categories/${parent.id}`, { isPopular: true, popularPosition: 1 })).status).toBe(200);
    const h = await home();
    expect(h.categories.map((c) => c.slug)).toEqual([`it7b-${tag}`]);
    expect(h.categories[0]!.children.map((c) => c.slug)).toEqual([`it7b-${tag}-sub`]);
    await a.request("PATCH", `/api/admin/categories/${parent.id}`, { isPopular: false });
    expect((await home()).categories.length).toBeGreaterThan(1);

    // In use → 409; empty → deleted
    expect((await a.request("DELETE", `/api/admin/categories/${running.id}`)).body.error).toBe("in_use");
    expect((await a.request("DELETE", `/api/admin/categories/${parent.id}`)).body.error).toBe("in_use");
    expect((await a.request("DELETE", `/api/admin/categories/${child.id}`)).status).toBe(200);
    expect((await a.request("DELETE", `/api/admin/categories/${parent.id}`)).status).toBe(200);
    expect(await audited("category.create", parent.id)).toBe(1);
    expect(await audited("category.delete", parent.id)).toBe(1);
    expect((await one<{ n: number }>(sql`select count(*)::int as n from audit_logs where actor_id = ${adminId} and action = 'category.update'`)).n).toBe(2);
  });

  test("brands and attributes: in use cannot be deleted; an unused one can", async () => {
    const { client: a } = await admin();
    const tag = rand();
    const brand = (await a.request("POST", "/api/admin/brands", { slug: `it7b-${tag}`, name: `Brand ${tag}` })).body;
    expect((await a.request("PATCH", `/api/admin/brands/${brand.id}`, { name: `Renamed ${tag}` })).body.name).toBe(`Renamed ${tag}`);
    const used = await one<{ id: string }>(sql`select brand_id as id from products where brand_id is not null and deleted_at is null limit 1`);
    expect((await a.request("DELETE", `/api/admin/brands/${used.id}`)).body.error).toBe("in_use");
    expect((await a.request("DELETE", `/api/admin/brands/${brand.id}`)).status).toBe(200);

    const attrs = (await a.request("GET", "/api/admin/attributes")).body as AdminAttributeList;
    const inUse = attrs.items.find((x) => x.usage > 0)!;
    expect((await a.request("DELETE", `/api/admin/attributes/${inUse.id}`)).body.error).toBe("in_use");
    expect((await a.request("PATCH", `/api/admin/attributes/${inUse.id}`, { isVariantAxis: !inUse.isVariantAxis })).body.error).toBe("in_use");
    const code = `it7b_${tag}`;
    const attr = (await a.request("POST", "/api/admin/attributes", { code, nameTh: "ทดสอบ", nameEn: "Test", isVariantAxis: false })).body;
    expect((await a.request("POST", "/api/admin/attributes", { code, nameTh: "ซ้ำ", nameEn: "Dup", isVariantAxis: false })).body.error).toBe("taken");
    expect((await a.request("DELETE", `/api/admin/attributes/${attr.id}`)).status).toBe(200);
  });

  test("home sections: order and on/off reach /api/catalog/home", async () => {
    const { client: a } = await admin();
    try {
      const items = [
        { key: "featured", enabled: true },
        { key: "banners", enabled: true },
        { key: "categories", enabled: true },
        { key: "flash_deals", enabled: true },
        { key: "best_sellers", enabled: true },
        { key: "new_arrivals", enabled: false },
      ];
      expect((await a.request("PUT", "/api/admin/home/sections", { items })).status).toBe(200);
      const h = await home();
      expect(h.sections).toEqual(["featured", "banners", "categories", "flash_deals", "best_sellers"]);
      expect(h.newArrivals).toEqual([]);
      expect(h.featured.length).toBeGreaterThan(0);
      // Every key exactly once
      const dup = [...items.slice(0, 5), { key: "featured", enabled: true }];
      expect((await a.request("PUT", "/api/admin/home/sections", { items: dup })).body.error).toBe("bad_sections");
      expect(((await a.request("GET", "/api/admin/home")).body as AdminHome).sections.find((s) => s.key === "new_arrivals")!.enabled).toBe(false);
    } finally {
      await db.execute(sql`delete from home_sections`);
    }
    expect((await home()).sections).toEqual(["banners", "categories", "flash_deals", "featured", "best_sellers", "new_arrivals"]);
  });

  test("featured products: only active ones; shown in the admin home view", async () => {
    const { client: a } = await admin();
    const shop = await freshShop();
    expect((await a.request("PUT", `/api/admin/products/${shop.productId}/featured`, { featured: true })).status).toBe(200);
    expect(((await a.request("GET", "/api/admin/home")).body as AdminHome).featured.some((p) => p.id === shop.productId)).toBe(true);
    expect((await a.request("PUT", `/api/admin/products/${shop.productId}/featured`, { featured: false })).status).toBe(200);
    await db.execute(sql`update products set status = 'draft' where id = ${shop.productId}`);
    expect((await a.request("PUT", `/api/admin/products/${shop.productId}/featured`, { featured: true })).body.error).toBe("not_active");
    expect(await audited("product.feature", shop.productId)).toBe(1);
  });

  test("banners: upload checked, hidden or out-of-window banners stay off the home page", async () => {
    const { client: a } = await admin();
    const presigned = await a.request("POST", "/api/admin/uploads/presign", { filename: "hero.png", contentType: "image/png", size: PNG.length });
    expect(presigned.status).toBe(200);
    expect(presigned.body.key).toStartWith("public/banners/");
    const base = { titleTh: "ลดใหญ่", titleEn: "Big sale", href: "/c/running" };
    // Not uploaded yet, and someone else's key
    expect((await a.request("POST", "/api/admin/banners", { ...base, key: presigned.body.key })).body.error).toBe("upload_missing");
    expect((await a.request("POST", "/api/admin/banners", { ...base, key: "public/stores/x/products/a.png" })).status).toBe(403);
    expect((await a.request("POST", "/api/admin/banners", { ...base, key: presigned.body.key, href: "javascript:alert(1)" })).status).toBe(422);

    const put = await fetch(presigned.body.url, { method: "PUT", headers: { "content-type": "image/png" }, body: PNG });
    expect(put.ok).toBe(true);
    const created = await a.request("POST", "/api/admin/banners", { ...base, key: presigned.body.key, isActive: false });
    expect(created.status).toBe(200);
    const banner = created.body as AdminBanner;
    try {
      expect(banner.live).toBe(false);
      expect((await home()).banners.some((b) => b.id === banner.id)).toBe(false);
      expect(((await a.request("PATCH", `/api/admin/banners/${banner.id}`, { isActive: true })).body as AdminBanner).live).toBe(true);
      expect((await home()).banners.some((b) => b.id === banner.id)).toBe(true);
      // Ended → gone again
      await a.request("PATCH", `/api/admin/banners/${banner.id}`, { startsAt: minutes(-10), endsAt: minutes(-5) });
      expect((await home()).banners.some((b) => b.id === banner.id)).toBe(false);
      expect((await a.request("PATCH", `/api/admin/banners/${banner.id}`, { startsAt: minutes(10), endsAt: minutes(5) })).body.error).toBe("bad_window");
    } finally {
      expect((await a.request("DELETE", `/api/admin/banners/${banner.id}`)).status).toBe(200);
    }
    expect(await audited("banner.create", banner.id)).toBe(1);
  });

  test("flash deals: validated, priced in the cart while running, ended early, store notified", async () => {
    const { client: a } = await admin();
    const shop = await freshShop();
    const me = await buyer();
    await me.request("POST", "/api/cart/items", { variantId: shop.variantId, quantity: 1 });
    expect(await unitPrice(me, shop.variantId)).toBe(50000);

    const window = { startsAt: minutes(-1), endsAt: minutes(60) };
    expect((await a.request("POST", "/api/admin/flash-deals", { sku: shop.sku, dealAmount: 50000, ...window })).body.error).toBe("not_a_discount");
    expect((await a.request("POST", "/api/admin/flash-deals", { sku: "NO-SUCH-SKU", dealAmount: 100, ...window })).status).toBe(404);
    expect((await a.request("POST", "/api/admin/flash-deals", { sku: shop.sku, dealAmount: 100, startsAt: minutes(-60), endsAt: minutes(-30) })).body.error).toBe("in_past");

    const running = (await a.request("POST", "/api/admin/flash-deals", { sku: shop.sku, dealAmount: 39900, ...window })).body as AdminFlashDeal;
    expect(running.status).toBe("running");
    expect(await unitPrice(me, shop.variantId)).toBe(39900);
    expect(await notified(shop.userId, "flash_deal.scheduled")).toBe(1);

    // Overlap on the same variant → 409; a later window is fine and can be edited or deleted before it starts
    expect((await a.request("POST", "/api/admin/flash-deals", { sku: shop.sku, dealAmount: 30000, startsAt: minutes(30), endsAt: minutes(90) })).body.error).toBe("overlap");
    const later = (await a.request("POST", "/api/admin/flash-deals", { sku: shop.sku, dealAmount: 30000, startsAt: minutes(120), endsAt: minutes(180) })).body as AdminFlashDeal;
    expect(later.status).toBe("upcoming");
    expect((await a.request("PATCH", `/api/admin/flash-deals/${later.id}`, { dealAmount: 29900 })).body.dealPrice.amount).toBe(29900);
    expect((await a.request("PATCH", `/api/admin/flash-deals/${later.id}`, { startsAt: minutes(50) })).body.error).toBe("overlap");
    expect((await a.request("DELETE", `/api/admin/flash-deals/${later.id}`)).status).toBe(200);

    // A running deal cannot be edited or deleted, only ended
    expect((await a.request("PATCH", `/api/admin/flash-deals/${running.id}`, { dealAmount: 100 })).body.error).toBe("already_started");
    expect((await a.request("DELETE", `/api/admin/flash-deals/${running.id}`)).body.error).toBe("already_started");
    expect(((await a.request("POST", `/api/admin/flash-deals/${running.id}/end`)).body as AdminFlashDeal).status).toBe("ended");
    expect(await unitPrice(me, shop.variantId)).toBe(50000);
    expect((await a.request("POST", `/api/admin/flash-deals/${running.id}/end`)).body.error).toBe("not_running");
    expect(await audited("flash_deal.end", running.id)).toBe(1);
  });

  test("store coupons: an admin disables one with a reason; shoppers can't use it, the store can't turn it back on", async () => {
    const { client: a } = await admin();
    const shop = await freshShop();
    const code = `B7${rand()}`.toUpperCase();
    const made = await shop.client.request("POST", "/api/seller/coupons", {
      code, kind: "amount", amountOff: 5000, minSpendAmount: 0, startsAt: minutes(-1), endsAt: minutes(600), usageLimit: null, perUserLimit: 1,
    });
    expect(made.status).toBe(200);
    const me = await buyer();
    await me.request("POST", "/api/cart/items", { variantId: shop.variantId, quantity: 1 });
    expect((await me.request("PUT", "/api/cart/coupons", { storeId: shop.storeId, code })).status).toBe(200);
    await me.request("DELETE", `/api/cart/coupons/${shop.storeId}`);

    const listed = (await a.request("GET", `/api/admin/coupons?q=${code}`)).body;
    expect(listed.items.map((c: AdminCoupon) => c.state)).toEqual(["live"]);
    expect((await a.request("POST", `/api/admin/coupons/${made.body.id}/disable`, { reason: "x" })).status).toBe(422);
    const off = (await a.request("POST", `/api/admin/coupons/${made.body.id}/disable`, { reason: "ส่วนลดผิดเงื่อนไข" })).body as AdminCoupon;
    expect(off).toMatchObject({ state: "disabled", disabledReason: "ส่วนลดผิดเงื่อนไข" });
    expect((await a.request("POST", `/api/admin/coupons/${made.body.id}/disable`, { reason: "อีกครั้ง" })).body.error).toBe("already_disabled");

    expect((await me.request("PUT", "/api/cart/coupons", { storeId: shop.storeId, code })).body).toMatchObject({ error: "coupon_rejected", reason: "inactive" });
    expect((await shop.client.request("PATCH", `/api/seller/coupons/${made.body.id}`, { isActive: true })).body.error).toBe("disabled_by_admin");
    const mine = (await shop.client.request("GET", "/api/seller/coupons")).body.items.find((c: { id: string }) => c.id === made.body.id);
    expect(mine).toMatchObject({ state: "disabled", disabledReason: "ส่วนลดผิดเงื่อนไข" });
    expect(await notified(shop.userId, "coupon.disabled")).toBe(1);
    expect(await audited("coupon.disable", made.body.id)).toBe(1);
  });

  test("platform fee: new orders use the new rate, earlier orders keep theirs", async () => {
    const { client: a } = await admin();
    const shop = await freshShop();
    const me = await buyer();
    try {
      expect((await a.request("GET", "/api/admin/settings")).body).toMatchObject({ commissionBps: env.COMMISSION_RATE_BPS, vatRateBps: 700, updatedAt: null });
      const before = await paidOrder(me, shop.variantId);
      expect((await a.request("PUT", "/api/admin/settings", { commissionBps: 5001 })).status).toBe(422);
      expect((await a.request("PUT", "/api/admin/settings", { commissionBps: 800 })).body).toMatchObject({ commissionBps: 800 });
      const after = await paidOrder(me, shop.variantId);
      const bps = async (orderId: string) => (await one<{ bps: number; amt: number; sub: number }>(sql`
        select commission_bps as bps, commission_amount as amt, subtotal_amount - discount_amount as sub from seller_orders where order_id = ${orderId}`));
      expect((await bps(before)).bps).toBe(env.COMMISSION_RATE_BPS);
      const now = await bps(after);
      expect(now.bps).toBe(800);
      expect(now.amt).toBe(Math.round((now.sub * 800) / 10_000));
      expect((await shop.client.request("GET", "/api/seller/finance/summary")).body.commissionRate).toBe(8);
      const log = await one<{ data: { from: number; to: number } }>(sql`select data from audit_logs where action = 'settings.commission' order by created_at desc limit 1`);
      expect(log.data).toEqual({ from: env.COMMISSION_RATE_BPS, to: 800 });
    } finally {
      await db.execute(sql`delete from platform_settings`);
    }
  });

  test("default shipping: a new fee reaches the checkout quote; one method must stay on", async () => {
    const { client: a } = await admin();
    const shop = await freshShop();
    const me = await buyer();
    const list = (await a.request("GET", "/api/admin/shipping-methods")).body as AdminShippingList;
    const standard = list.items.find((m) => m.code === "standard")!;
    const others = list.items.filter((m) => m.id !== standard.id && m.isActive);
    try {
      expect((await a.request("PATCH", `/api/admin/shipping-methods/${standard.id}`, { feeAmount: 4500, freeThresholdAmount: null })).status).toBe(200);
      const session = (await me.request("POST", "/api/checkout/sessions", { source: "buy_now", variantId: shop.variantId, quantity: 1 })).body.id as string;
      const q = (await me.request("GET", `/api/checkout/sessions/${session}`)).body as CheckoutDto;
      expect(q.groups[0]!.shippingOptions.find((o) => o.code === "standard")!.fee.amount).toBe(4500);

      expect((await a.request("PATCH", `/api/admin/shipping-methods/${standard.id}`, { etaDaysMin: 5, etaDaysMax: 2 })).body.error).toBe("bad_eta");
      for (const m of others) expect((await a.request("PATCH", `/api/admin/shipping-methods/${m.id}`, { isActive: false })).status).toBe(200);
      expect((await a.request("PATCH", `/api/admin/shipping-methods/${standard.id}`, { isActive: false })).body.error).toBe("last_method");
    } finally {
      for (const m of list.items) {
        await db.execute(sql`update shipping_methods set fee_amount = ${m.fee.amount}, free_threshold_amount = ${m.freeThreshold?.amount ?? null},
          eta_days_min = ${m.etaDaysMin}, eta_days_max = ${m.etaDaysMax}, is_active = ${m.isActive} where id = ${m.id}`);
      }
    }
    // Only the successful change is recorded (bad_eta and last_method changed nothing)
    expect(await audited("shipping.update", standard.id)).toBe(1);
  });

  test("CSV reports: header, today's order, money in baht, range checked, export audited", async () => {
    const { client: a, id: adminId } = await admin();
    const shop = await freshShop();
    const me = await buyer();
    const orderId = await paidOrder(me, shop.variantId);
    const o = await one<{ number: string; total: number }>(sql`select number, total_amount as total from orders where id = ${orderId}`);
    const today = bangkokToday();

    const res = await a.request("GET", `/api/admin/reports/orders?from=${today}&to=${today}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("content-disposition")).toContain(`markethub-orders-${today}_${today}.csv`);
    expect(res.text.charCodeAt(0)).toBe(0xfeff);
    const lines = res.text.slice(1).trim().split("\r\n");
    expect(lines[0]!.split(",").slice(0, 3)).toEqual(["order_number", "created_at", "status"]);
    const row = lines.find((l) => l.startsWith(o.number))!;
    expect(row).toContain((o.total / 100).toFixed(2));

    const balances = await a.request("GET", `/api/admin/reports/finance/store-balances?from=${today}&to=${today}`);
    expect(balances.status).toBe(200);
    expect(balances.text.split("\r\n")[0]).toStartWith("\ufeffstore,store_slug,sales");
    for (const kind of ["finance/payments", "finance/refunds", "inventory-movements", "audit"]) {
      expect({ kind, status: (await a.request("GET", `/api/admin/reports/${kind}?from=${today}&to=${today}`)).status }).toEqual({ kind, status: 200 });
    }
    expect((await a.request("GET", "/api/admin/reports/orders?from=2025-01-01&to=2026-12-31")).body.error).toBe("range_too_long");
    expect((await a.request("GET", "/api/admin/reports/orders?from=2026-02-01&to=2026-01-01")).body.error).toBe("bad_range");
    expect((await a.request("GET", "/api/admin/reports/orders?from=2026-02-30&to=2026-03-01")).body.error).toBe("bad_date");
    expect((await one<{ n: number }>(sql`select count(*)::int as n from audit_logs where actor_id = ${adminId} and action = 'report.export'`)).n).toBe(6);
  });
});
