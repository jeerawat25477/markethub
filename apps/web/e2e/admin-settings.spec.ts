import { readFile } from "node:fs/promises";
import { adminSession, createVerifiedUser, expect, test, withDb } from "./helpers";

/**
 * Phase 7B: an admin runs the home page (sections and banners), schedules a flash deal that
 * shoppers see, switches off a store's coupon (the seller sees why), changes the platform
 * fee and downloads a CSV report. Shared settings are put back in `finally`, and nothing
 * here touches shipping (checkout.spec counts on the default fees).
 */

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAE0lEQVQImWP4z8DwnwGM/zMwAAAf7gP9qS/A4gAAAABJRU5ErkJggg==", "base64");
/** After a save the page re-renders on the server; a cold dev server can take ~10 s for that. */
const SAVED = 30_000;
const rand = () => Math.random().toString(36).slice(2, 8);

test("home page: switch a section off and add a banner; shoppers see both within a minute", async ({ page, browser, isMobile }) => {
  test.skip(isMobile, "shared home settings: desktop only, so two projects don't race");
  test.slow();
  test.setTimeout(180_000);
  const admin = await adminSession(browser);
  const ap = await admin.newPage();
  const title = `โปรทดสอบ ${rand()}`;
  try {
    await ap.goto("/admin/home");
    await ap.getByTestId("section-toggle-new_arrivals").uncheck();
    // Keyboard-reachable reorder: move "recommended" above "flash deals"
    await ap.getByRole("button", { name: "เลื่อน สินค้าแนะนำ ขึ้น" }).click();
    await ap.getByTestId("home-sections-save").click();
    await expect(ap.getByText("บันทึกแล้ว")).toBeVisible();
    await expect(ap.getByTestId("home-section").nth(2)).toHaveAttribute("data-key", "featured", { timeout: SAVED });

    await ap.goto("/admin/banners");
    await ap.getByTestId("banner-add").click();
    const form = ap.getByTestId("banner-add-form");
    await form.getByTestId("banner-add-image").setInputFiles({ name: "hero.png", mimeType: "image/png", buffer: PNG });
    await form.getByLabel("หัวข้อ (ไทย)").fill(title);
    await form.getByLabel("หัวข้อ (อังกฤษ)").fill("E2E promo");
    await form.getByLabel("ลิงก์").fill("/c/audio");
    await ap.getByTestId("banner-add-submit").click();
    await expect(ap.getByTestId("admin-banner").filter({ hasText: title })).toHaveAttribute("data-live", "true", { timeout: SAVED });

    // The home page is cached for up to 60 s
    await expect(async () => {
      await page.goto("/");
      await expect(page.getByText(title)).toBeAttached({ timeout: 1_000 });
      await expect(page.locator("#new")).toHaveCount(0, { timeout: 1_000 });
    }).toPass({ timeout: 90_000, intervals: [5_000] });
  } finally {
    await withDb(async (sql) => {
      await sql`delete from home_sections`;
      await sql`delete from banners where title_th = ${title}`;
    });
    await admin.close();
  }
});

test("flash deal: an admin schedules it, the shopper sees the deal price, ending it restores the price", async ({ page, browser, isMobile }) => {
  test.skip(isMobile, "one deal per variant at a time: desktop only");
  test.slow();
  // A single-variant product priced ≥ ฿1,000 with stock and no deal now; ฿1 off keeps it out of catalog.spec's ≤ ฿500 filter
  const [v] = await withDb(
    (sql) => sql<{ sku: string; slug: string; price: number }[]>`
      select v.sku, p.slug, v.price_amount as price from product_variants v join products p on p.id = v.product_id
      join stores s on s.id = p.store_id join inventory i on i.variant_id = v.id
      where p.status = 'active' and s.status = 'active' and v.is_active and v.price_amount >= 100000 and i.on_hand - i.reserved > 0
        and (select count(*) from product_variants o where o.product_id = p.id and o.is_active) = 1
        and not exists (select 1 from flash_deals f where f.variant_id = v.id and f.ends_at > now())
      order by p.slug limit 1`,
  );
  expect(v).toBeDefined();
  const deal = v!.price - 100;
  const admin = await adminSession(browser);
  const ap = await admin.newPage();
  try {
    await ap.goto("/admin/flash-deals");
    await ap.getByTestId("deal-add").click();
    const form = ap.getByTestId("deal-add-form");
    await form.getByLabel("SKU").fill(v!.sku);
    await form.getByLabel("ราคาดีล (฿)").fill((deal / 100).toFixed(2));
    // datetime-local in the browser's zone: started a minute ago, ends in an hour
    const local = (ms: number) => {
      const d = new Date(Date.now() + ms);
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };
    await form.getByLabel("เริ่ม").fill(local(-60_000));
    await form.getByLabel("สิ้นสุด").fill(local(3_600_000));
    await ap.getByTestId("deal-add-submit").click();
    const row = ap.getByTestId("admin-deal").filter({ hasText: v!.sku });
    await expect(row).toHaveAttribute("data-status", "running", { timeout: SAVED });

    await page.goto(`/p/${v!.slug}`);
    await expect(page.getByTestId("price").first()).toHaveAttribute("data-amount", String(deal));

    await row.getByTestId("deal-end").click();
    await ap.getByTestId("deal-end-confirm").click();
    await expect(ap.getByTestId("admin-deal").filter({ hasText: v!.sku })).toHaveCount(0, { timeout: SAVED });
    await page.reload();
    await expect(page.getByTestId("price").first()).toHaveAttribute("data-amount", String(v!.price));
  } finally {
    await withDb((sql) => sql`delete from flash_deals where variant_id = (select id from product_variants where sku = ${v!.sku}) and created_by is not null`);
    await admin.close();
  }
});

test("store coupon: an admin disables it with a reason; the seller sees why and can't turn it back on", async ({ page, context, browser }) => {
  test.slow();
  const { email } = await createVerifiedUser(context, "coupon7b");
  const slug = `e2e-coupon-${rand()}`;
  const applied = await context.request.post("/api/seller-applications", {
    data: { storeName: `ร้านคูปอง ${rand()}`, storeSlug: slug, description: "", contactPhone: "0812345678", businessType: "individual" },
  });
  expect(applied.ok()).toBeTruthy();
  const admin = await adminSession(browser);
  expect((await admin.request.post(`/api/admin/seller-applications/${(await applied.json()).id}/approve`)).ok()).toBeTruthy();
  const code = `E2E${rand()}`.toUpperCase();
  const made = await context.request.post("/api/seller/coupons", {
    data: { code, kind: "amount", amountOff: 5000, minSpendAmount: 0, startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString(), usageLimit: null, perUserLimit: 1 },
  });
  expect(made.ok(), `${email} coupon`).toBeTruthy();

  const ap = await admin.newPage();
  await ap.goto(`/admin/coupons?q=${code}`);
  const row = ap.getByTestId("admin-coupon").filter({ hasText: code });
  await row.getByTestId("coupon-disable").click();
  await ap.getByTestId("coupon-disable-reason").fill("โค้ดนี้ให้ส่วนลดเกินนโยบาย");
  await ap.getByTestId("coupon-disable-confirm").click();
  await expect(row).toHaveAttribute("data-state", "disabled", { timeout: SAVED });
  await admin.close();

  await page.goto("/seller/coupons");
  const mine = page.getByTestId("coupon-row").filter({ hasText: code });
  await expect(mine.getByTestId("coupon-admin-reason")).toContainText("โค้ดนี้ให้ส่วนลดเกินนโยบาย");
  await expect(mine.getByRole("button", { name: "เปิด", exact: true })).toHaveCount(0);
  expect((await context.request.patch(`/api/seller/coupons/${(await made.json()).id}`, { data: { isActive: true } })).status()).toBe(409);
});

test("platform fee and CSV report", async ({ browser, isMobile }) => {
  test.skip(isMobile, "shared fee setting: desktop only");
  test.slow();
  const admin = await adminSession(browser);
  const ap = await admin.newPage();
  try {
    await ap.goto("/admin/settings");
    await ap.getByTestId("commission-edit").click();
    await ap.getByTestId("commission-edit-commissionBps").fill("600");
    await ap.getByTestId("commission-edit-submit").click();
    await expect(ap.getByTestId("commission-rate")).toHaveText("6%", { timeout: SAVED });
  } finally {
    await withDb((sql) => sql`delete from platform_settings`);
  }

  await ap.goto("/admin/reports");
  const [download] = await Promise.all([ap.waitForEvent("download"), ap.getByTestId("report-download").click()]);
  expect(download.suggestedFilename()).toMatch(/^markethub-orders-\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/);
  const text = await readFile((await download.path())!, "utf8");
  expect(text.replace(/^﻿/, "").split("\r\n")[0]).toBe(
    "order_number,created_at,status,customer_email,stores,subtotal,discount,shipping,vat,total,commission,paid_at,cancelled_at",
  );
  await admin.close();
});
