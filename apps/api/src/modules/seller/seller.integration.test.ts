import { describe, expect, test } from "bun:test";
import type { ImportDto, SellerProductDetail } from "@repo/contracts";

/**
 * Seller Center end to end through the API: apply → admin approves → products, variants,
 * stock, images (real uploads to storage + the worker's thumbnail job) and CSV imports
 * (run through the signed internal endpoint, like the worker). `bun run test:integration`.
 */
const enabled = process.env.INTEGRATION_DB === "1";
const { db, sql } = enabled ? { ...(await import("@repo/db")), ...(await import("drizzle-orm")) } : ({} as never);
const { Client, ORIGIN, verifiedClient } = enabled ? await import("../../testing/client") : ({} as typeof import("../../testing/client"));
const { app } = enabled ? await import("../../app") : ({} as never);
const { env } = enabled ? await import("../../env") : ({} as never);
const { storage } = enabled ? await import("../../lib/services") : ({} as never);
const media = enabled ? await import("../../../../worker/src/jobs/media") : ({} as never);
const { signWebhook, SIGNATURE_HEADER } = await import("@repo/queue");
type Client = InstanceType<typeof Client>;

const rows = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)) as unknown as T[];
const one = async <T>(q: ReturnType<typeof sql>) => (await rows<T>(q))[0]!;
const d = enabled ? describe : describe.skip;

/** 2×2 red PNG (made with sharp). */
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAE0lEQVQImWP4z8DwnwGM/zMwAAAf7gP9qS/A4gAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

async function admin() {
  const { client, email } = await verifiedClient("admin");
  await db.execute(sql`update "user" set role = 'admin' where email = ${email}`);
  return client;
}

const slug = (tag: string) => `${tag}-${Math.random().toString(36).slice(2, 8)}`;
const application = (storeSlug: string) => ({
  storeName: "ร้านทดสอบ",
  storeSlug,
  description: "ร้านสำหรับ integration test",
  contactPhone: "0812345678",
  businessType: "individual" as const,
});

/** A verified user turned into the owner of a new active store. */
async function seller(boss: Client, tag = "seller") {
  const { client, email } = await verifiedClient(tag);
  const applied = await client.request("POST", "/api/seller-applications", application(slug("it-store")));
  expect(applied.status).toBe(200);
  const approved = await boss.request("POST", `/api/admin/seller-applications/${applied.body.id}/approve`);
  expect(approved.status).toBe(200);
  return { client, email, storeId: approved.body.storeId as string };
}

const leafCategory = () => one<{ id: string }>(sql`select id from categories where slug = 'men-clothing'`);

async function draftProduct(c: Client, title = "เสื้อทดสอบ Integration Tee") {
  const { id: categoryId } = await leafCategory();
  const res = await c.request("POST", "/api/seller/products", { title, description: "รายละเอียดสินค้า", categoryId, brandId: null });
  expect(res.status).toBe(200);
  return res.body.id as string;
}

const sku = () => `IT-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
const addVariant = (c: Client, productId: string, over: Record<string, unknown> = {}) =>
  c.request("POST", `/api/seller/products/${productId}/variants`, { sku: sku(), options: { color: "ดำ", size: "M" }, price: 19900, compareAt: null, stock: 10, ...over });

/** Presign → PUT the bytes to storage → tell the API, like the browser does. */
async function upload(c: Client, purpose: "product_image" | "store_logo" | "import_csv", bytes: Uint8Array | string, contentType: string, filename: string) {
  const size = typeof bytes === "string" ? new TextEncoder().encode(bytes).byteLength : bytes.byteLength;
  const presigned = await c.request("POST", "/api/seller/uploads/presign", { purpose, filename, contentType, size });
  expect(presigned.status).toBe(200);
  const put = await fetch(presigned.body.url, { method: "PUT", headers: { "content-type": contentType }, body: typeof bytes === "string" ? bytes : new Uint8Array(bytes) });
  expect(put.status).toBe(200);
  return presigned.body.key as string;
}

async function addImage(c: Client, productId: string) {
  const key = await upload(c, "product_image", PNG, "image/png", "red.png");
  const res = await c.request("POST", `/api/seller/products/${productId}/images`, { key, alt: "รูปทดสอบ" });
  expect(res.status).toBe(200);
  return { key, detail: res.body as SellerProductDetail };
}

/** sum(movements) must always equal the inventory row. */
const ledgerMatches = async (variantId: string) =>
  (
    await one<{ ok: boolean }>(sql`
    select (i.on_hand = coalesce(sum(m.delta_on_hand), 0) and i.reserved = coalesce(sum(m.delta_reserved), 0)) as ok
    from inventory i left join inventory_movements m on m.variant_id = i.variant_id
    where i.variant_id = ${variantId} group by i.on_hand, i.reserved`)
  ).ok;

/** Run an import the way the worker does: signed POST to the internal endpoint. */
async function runImport(importId: string, secret = env.INTERNAL_JOB_SECRET) {
  const body = JSON.stringify({ importId });
  return app.handle(
    new Request(`${ORIGIN}/api/internal/jobs/catalog-import`, {
      method: "POST",
      headers: { "content-type": "application/json", [SIGNATURE_HEADER]: signWebhook(secret, body) },
      body,
    }),
  );
}

d("seller applications", () => {
  test("apply → approve makes a seller with a store, membership, audit and email", async () => {
    const boss = await admin();
    const { client, email } = await verifiedClient("apply");
    const storeSlug = slug("it-apply");
    const applied = await client.request("POST", "/api/seller-applications", application(storeSlug));
    expect(applied.status).toBe(200);
    expect((await client.request("POST", "/api/seller-applications", application(slug("it-again")))).status).toBe(409);
    // Another user cannot take the pending slug
    const other = await verifiedClient("apply-other");
    expect((await other.client.request("POST", "/api/seller-applications", application(storeSlug))).body).toEqual({ error: "slug_taken" });

    expect((await client.request("GET", "/api/admin/seller-applications")).status).toBe(403);
    expect((await client.request("GET", "/api/seller/overview")).status).toBe(403);
    const list = await boss.request("GET", "/api/admin/seller-applications?status=pending");
    expect(list.body.items.some((a: { id: string }) => a.id === applied.body.id)).toBe(true);

    const approved = await boss.request("POST", `/api/admin/seller-applications/${applied.body.id}/approve`);
    expect(approved.status).toBe(200);
    expect((await boss.request("POST", `/api/admin/seller-applications/${applied.body.id}/approve`)).status).toBe(409);

    const user = await one<{ role: string }>(sql`select role from "user" where email = ${email}`);
    expect(user.role).toBe("seller");
    const store = await one<{ slug: string; status: string; members: number }>(sql`
      select s.slug, s.status, (select count(*)::int from store_members m where m.store_id = s.id and m.role = 'owner') as members
      from stores s where s.id = ${approved.body.storeId}`);
    expect(store).toEqual({ slug: storeSlug, status: "active", members: 1 });
    expect((await one<{ n: number }>(sql`select count(*)::int as n from audit_logs where action = 'seller_application.approve' and entity_id = ${applied.body.id}`)).n).toBe(1);
    expect((await one<{ n: number }>(sql`select count(*)::int as n from outbox_events where type = 'email.send' and payload->>'to' = ${email}`)).n).toBeGreaterThanOrEqual(2);

    // The role is read per request: Seller Center opens at once
    const mine = await client.request("GET", "/api/seller-applications/mine");
    expect(mine.body.store.slug).toBe(storeSlug);
    expect((await client.request("GET", "/api/seller/overview")).status).toBe(200);
    expect((await client.request("POST", "/api/seller-applications", application(slug("it-more")))).body).toEqual({ error: "already_seller" });
  });

  test("a rejected applicant sees the reason and can apply again", async () => {
    const boss = await admin();
    const { client } = await verifiedClient("reject");
    const applied = await client.request("POST", "/api/seller-applications", application(slug("it-rej")));
    expect((await boss.request("POST", `/api/admin/seller-applications/${applied.body.id}/reject`, { reason: "ข้อมูลไม่ครบ" })).status).toBe(200);
    const mine = await client.request("GET", "/api/seller-applications/mine");
    expect(mine.body.application).toMatchObject({ status: "rejected", rejectReason: "ข้อมูลไม่ครบ" });
    expect((await client.request("POST", "/api/seller-applications", application(slug("it-rej2")))).status).toBe(200);
  });
});

d("seller catalog", () => {
  test("create → variants → image → submit → admin approves → shoppers find it", async () => {
    const boss = await admin();
    const { client } = await seller(boss);
    const title = `Integration Publish ${Math.random().toString(36).slice(2, 7)}`;
    const id = await draftProduct(client, title);

    const early = await client.request("POST", `/api/seller/products/${id}/submit`);
    expect(early.status).toBe(422);
    expect(early.body.error).toBe("cannot_publish:no_variant,no_image");

    const first = await addVariant(client, id, { compareAt: 29000 });
    expect(first.status).toBe(200);
    expect((await addVariant(client, id, { options: { color: "ดำ", size: "M" } })).body).toEqual({ error: "duplicate_options" });
    expect((await addVariant(client, id, { sku: first.body.variants[0].sku, options: { color: "ขาว" } })).body).toEqual({ error: "sku_taken" });
    expect((await addVariant(client, id, { options: { color: "แดง" }, price: 10000, compareAt: 9000 })).status).toBe(422);
    const second = await addVariant(client, id, { options: { color: "ดำ", size: "L" }, stock: 0 });
    expect(second.body.variants).toHaveLength(2);
    expect(second.body.publishIssues).toEqual(["no_image"]);

    const { detail } = await addImage(client, id);
    expect(detail.publishIssues).toEqual([]);
    // Submitting waits for review (ADR-045): shoppers do not see it yet
    const submitted = await client.request("POST", `/api/seller/products/${id}/submit`);
    expect(submitted.status).toBe(200);
    expect(submitted.body.status).toBe("pending_review");
    expect(submitted.body.submittedAt).not.toBeNull();
    expect((await new Client().request("GET", `/api/catalog/products/${submitted.body.slug}`)).status).toBe(404);
    expect((await boss.request("POST", `/api/admin/products/${id}/approve`)).body.status).toBe("active");
    const published = await client.request("GET", `/api/seller/products/${id}`);
    expect(published.body.status).toBe("active");

    const pdp = await new Client().request("GET", `/api/catalog/products/${published.body.slug}`);
    expect(pdp.status).toBe(200);
    const search = await new Client().request("GET", `/api/catalog/search?q=${encodeURIComponent(title)}`);
    expect(search.body.items.map((p: { slug: string }) => p.slug)).toContain(published.body.slug);

    // Turning off the last active variant of a live product is refused
    const [a, b] = published.body.variants as { id: string }[];
    expect((await client.request("PATCH", `/api/seller/variants/${a!.id}`, { isActive: false })).status).toBe(200);
    expect((await client.request("PATCH", `/api/seller/variants/${b!.id}`, { isActive: false })).body).toEqual({ error: "last_active_variant" });

    // Price change is audited
    expect((await client.request("PATCH", `/api/seller/variants/${b!.id}`, { price: 25900 })).status).toBe(200);
    expect((await one<{ n: number }>(sql`select count(*)::int as n from audit_logs where action = 'variant.price' and entity_id = ${b!.id}`)).n).toBe(1);

    // Archive hides it from shoppers
    expect((await client.request("DELETE", `/api/seller/products/${id}`)).body.status).toBe("archived");
    expect((await new Client().request("GET", `/api/catalog/products/${published.body.slug}`)).status).toBe(404);
  });

  test("stock adjustments write movements and cannot go below reserved", async () => {
    const boss = await admin();
    const { client } = await seller(boss);
    const id = await draftProduct(client);
    const created = await addVariant(client, id, { stock: 5 });
    const variantId = created.body.variants[0].id as string;
    const adjust = (body: Record<string, unknown>) => client.request("POST", `/api/seller/variants/${variantId}/stock`, body);

    expect((await adjust({ mode: "add", quantity: 3, note: "รับของเพิ่ม" })).body.variants[0].onHand).toBe(8);
    expect((await adjust({ mode: "set", quantity: 2 })).body.variants[0].onHand).toBe(2);
    expect((await adjust({ mode: "add", quantity: -5 })).body).toEqual({ error: "negative" });
    await db.execute(sql`update inventory set reserved = 2 where variant_id = ${variantId}`);
    await db.execute(sql`insert into inventory_movements (variant_id, delta_on_hand, delta_reserved, reason, note) values (${variantId}, 0, 2, 'adjust', 'test hold')`);
    expect((await adjust({ mode: "set", quantity: 1 })).body).toEqual({ error: "below_reserved" });
    expect(await ledgerMatches(variantId)).toBe(true);
    const moves = await rows<{ reason: string; delta: number }>(sql`select reason, delta_on_hand as delta from inventory_movements where variant_id = ${variantId} and delta_on_hand <> 0 order by created_at`);
    expect(moves).toEqual([{ reason: "adjust", delta: 5 }, { reason: "adjust", delta: 3 }, { reason: "adjust", delta: -6 }]);
    expect((await one<{ n: number }>(sql`select count(*)::int as n from audit_logs where action = 'stock.adjust' and entity_id = ${variantId}`)).n).toBe(2);
    await db.execute(sql`update inventory set reserved = 0 where variant_id = ${variantId}`);
    await db.execute(sql`insert into inventory_movements (variant_id, delta_on_hand, delta_reserved, reason, note) values (${variantId}, 0, -2, 'adjust', 'test release')`);
  });

  test("stores cannot see or change each other's products", async () => {
    const boss = await admin();
    const a = await seller(boss, "owner-a");
    const b = await seller(boss, "owner-b");
    const id = await draftProduct(a.client);
    const variantId = (await addVariant(a.client, id)).body.variants[0].id as string;
    expect((await b.client.request("GET", `/api/seller/products/${id}`)).status).toBe(404);
    expect((await b.client.request("PATCH", `/api/seller/products/${id}`, { title: "ขโมย" })).status).toBe(404);
    expect((await b.client.request("POST", `/api/seller/variants/${variantId}/stock`, { mode: "set", quantity: 0 })).status).toBe(404);
    expect((await b.client.request("GET", "/api/seller/products")).body.items.some((p: { id: string }) => p.id === id)).toBe(false);

    // A suspended store can look but not change anything
    await db.execute(sql`update stores set status = 'suspended', suspended_reason = 'integration test' where id = ${a.storeId}`);
    expect((await a.client.request("GET", `/api/seller/products/${id}`)).status).toBe(200);
    expect((await a.client.request("PATCH", `/api/seller/products/${id}`, { title: "ใหม่" })).body).toEqual({ error: "store_suspended" });
    await db.execute(sql`update stores set status = 'active', suspended_reason = null where id = ${a.storeId}`);
  });
});

d("seller uploads", () => {
  test("images get a thumbnail from the worker job; foreign keys are refused", async () => {
    const boss = await admin();
    const a = await seller(boss, "img-a");
    const b = await seller(boss, "img-b");
    const id = await draftProduct(a.client);
    const { key, detail } = await addImage(a.client, id);
    expect(key.startsWith(`public/stores/${a.storeId}/products/`)).toBe(true);
    expect(detail.images[0]).toMatchObject({ status: "pending", thumbUrl: null });

    const asset = await one<{ id: string }>(sql`select id from media_assets where storage_key = ${key}`);
    const out = await media.processMedia({ mediaAssetId: asset.id });
    expect(out).toMatchObject({ width: 2, height: 2, thumbKey: media.thumbKeyFor(key) });
    expect(await storage.exists(media.thumbKeyFor(key))).toBe(true);
    const after = (await a.client.request("GET", `/api/seller/products/${id}`)).body as SellerProductDetail;
    expect(after.images[0]).toMatchObject({ status: "ready" });
    expect(after.images[0]!.thumbUrl).toContain(".thumb.webp");

    // Store B cannot attach store A's file, nor a key outside its prefix
    expect((await b.client.request("POST", `/api/seller/products/${await draftProduct(b.client)}/images`, { key })).body).toEqual({ error: "foreign_key" });
    // Wrong type is refused at presign
    expect((await a.client.request("POST", "/api/seller/uploads/presign", { purpose: "product_image", filename: "x.csv", contentType: "text/csv", size: 10 })).status).toBe(422);

    // A file sharp cannot read is marked failed and does not count for publishing
    const junkKey = await upload(a.client, "product_image", new TextEncoder().encode("not an image"), "image/png", "junk.png");
    const junk = await a.client.request("POST", `/api/seller/products/${id}/images`, { key: junkKey });
    const junkAsset = await one<{ id: string }>(sql`select id from media_assets where storage_key = ${junkKey}`);
    expect(await media.processMedia({ mediaAssetId: junkAsset.id })).toHaveProperty("failed");
    expect((await a.client.request("GET", `/api/seller/products/${id}`)).body.images.map((i: { status: string }) => i.status)).toEqual(["ready", "failed"]);

    // Delete removes the row and queues the file clean-up
    const removed = await a.client.request("DELETE", `/api/seller/products/${id}/images/${junk.body.images[1].id}`);
    expect(removed.body.images).toHaveLength(1);
    const cleanup = await one<{ keys: string[] }>(sql`select payload->'keys' as keys from outbox_events where type = 'media.delete' order by created_at desc limit 1`);
    expect(cleanup.keys).toEqual([junkKey]);
  });
});

d("CSV import", () => {
  test("good rows are written, bad cells are reported, and a re-run updates", async () => {
    const boss = await admin();
    const { client, storeId } = await seller(boss, "csv");
    const other = await one<{ sku: string }>(sql`select pv.sku from product_variants pv join products p on p.id = pv.product_id where p.store_id <> ${storeId} limit 1`);
    const handle = slug("it-csv");
    const s1 = sku();
    const s2 = sku();
    const csv = [
      "handle,title,category,brand,description,sku,color,size,price,compare_at,stock",
      `${handle},เสื้อนำเข้า CSV,men-clothing,Siam Cotton,"ผ้านุ่ม, ใส่สบาย",${s1},ดำ,M,199.00,290,12`,
      `${handle},เสื้อนำเข้า CSV,men-clothing,Siam Cotton,"ผ้านุ่ม, ใส่สบาย",${s2},ดำ,L,"1,299.50",,0`,
      `${handle},เสื้อนำเข้า CSV,men-clothing,,,${other.sku},ขาว,M,100,,1`,
      `${slug("it-bad")},x,no-such,,,${sku()},,,abc,,-1`,
    ].join("\n");
    const key = await upload(client, "import_csv", csv, "text/csv", "products.csv");
    const created = await client.request("POST", "/api/seller/imports", { key, fileName: "products.csv" });
    expect(created.status).toBe(200);
    expect(created.body.status).toBe("queued");
    expect(await one<{ n: number }>(sql`select count(*)::int as n from outbox_events where type = 'catalog.import' and payload->>'importId' = ${created.body.id}`)).toEqual({ n: 1 });

    expect((await runImport(created.body.id, "x".repeat(40))).status).toBe(401);
    const res = await runImport(created.body.id);
    expect(res.status).toBe(200);
    const done = (await client.request("GET", `/api/seller/imports/${created.body.id}`)).body as ImportDto;
    expect(done).toMatchObject({ status: "completed", totalRows: 4, createdCount: 2, updatedCount: 0 });
    expect(done.errors.map((e) => [e.row, e.column])).toEqual([[4, "sku"], [5, "title"], [5, "category"], [5, "price"], [5, "stock"]]);

    const product = await one<{ id: string; status: string; brand: string }>(sql`
      select p.id, p.status, b.name as brand from products p left join brands b on b.id = p.brand_id where p.slug = ${handle} and p.store_id = ${storeId}`);
    expect(product).toMatchObject({ status: "draft", brand: "Siam Cotton" });
    const variants = await rows<{ sku: string; price: number; compareAt: number | null; onHand: number; id: string }>(sql`
      select pv.id, pv.sku, pv.price_amount as price, pv.compare_at_amount as "compareAt", i.on_hand as "onHand"
      from product_variants pv join inventory i on i.variant_id = pv.id where pv.product_id = ${product.id} order by pv.position`);
    expect(variants.map(({ id: _, ...v }) => v)).toEqual([
      { sku: s1, price: 19900, compareAt: 29000, onHand: 12 },
      { sku: s2, price: 129950, compareAt: null, onHand: 0 },
    ]);
    for (const v of variants) expect(await ledgerMatches(v.id)).toBe(true);
    expect((await one<{ n: number }>(sql`select count(*)::int as n from inventory_movements where variant_id = ${variants[0]!.id} and reason = 'import'`)).n).toBe(1);

    const report = await client.request("GET", `/api/seller/imports/${created.body.id}/errors.csv`);
    expect(report.status).toBe(200);
    expect(report.headers.get("content-type")).toContain("text/csv");

    // Same handle again: existing SKU is updated, stock set to the new number
    const again = [`handle,title,category,sku,price,stock`, `${handle},เสื้อนำเข้า CSV v2,men-clothing,${s1},249,7`].join("\n");
    const key2 = await upload(client, "import_csv", again, "text/csv", "again.csv");
    const second = await client.request("POST", "/api/seller/imports", { key: key2, fileName: "again.csv" });
    await runImport(second.body.id);
    expect((await client.request("GET", `/api/seller/imports/${second.body.id}`)).body).toMatchObject({ status: "completed", createdCount: 0, updatedCount: 1, errorCount: 0 });
    expect(await one(sql`select pv.price_amount as price, i.on_hand as "onHand" from product_variants pv join inventory i on i.variant_id = pv.id where pv.sku = ${s1}`)).toEqual({ price: 24900, onHand: 7 });
    expect(await ledgerMatches(variants[0]!.id)).toBe(true);
    // Running a finished import again changes nothing
    expect(await (await runImport(second.body.id)).json()).toEqual({ status: "completed" });
  });

  test("a file without the needed columns fails as a whole", async () => {
    const boss = await admin();
    const { client } = await seller(boss, "csv-bad");
    const key = await upload(client, "import_csv", "name,price\nx,1", "text/csv", "bad.csv");
    const created = await client.request("POST", "/api/seller/imports", { key, fileName: "bad.csv" });
    await runImport(created.body.id);
    expect((await client.request("GET", `/api/seller/imports/${created.body.id}`)).body).toMatchObject({ status: "failed", failureReason: "missing_columns:handle,title,category,sku,stock" });
  });
});
