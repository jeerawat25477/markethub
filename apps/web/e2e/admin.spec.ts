import type { Browser, BrowserContext, Page } from "@playwright/test";
import { adminSession, createVerifiedUser, expect, otherSession, test, withDb } from "./helpers";

/**
 * Phase 7A: a seller submits a product and an admin approves it before shoppers see it; an
 * admin suspends the store (its products disappear) and reinstates it; an admin records a
 * payout the seller then sees; the dashboard and audit log show what happened.
 */

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAE0lEQVQImWP4z8DwnwGM/zMwAAAf7gP9qS/A4gAAAABJRU5ErkJggg==", "base64");
const rand = () => Math.random().toString(36).slice(2, 8);

/** A verified seller with an approved store; returns the store's id. */
async function openStore(context: BrowserContext, browser: Browser) {
  await createVerifiedUser(context, "admin7");
  const slug = `e2e-admin-${rand()}`;
  const applied = await context.request.post("/api/seller-applications", {
    data: { storeName: `ร้านตรวจ ${rand()}`, storeSlug: slug, description: "", contactPhone: "0812345678", businessType: "individual" },
  });
  expect(applied.ok()).toBeTruthy();
  const admin = await adminSession(browser);
  expect((await admin.request.post(`/api/admin/seller-applications/${(await applied.json()).id}/approve`)).ok()).toBeTruthy();
  await admin.close();
  const [store] = await withDb((sql) => sql<{ id: string }[]>`select id from stores where slug = ${slug}`);
  return store!.id;
}

/** A ready-to-sell product at ฿900 (above the catalog spec's ฿500 filter); returns its title. */
async function draftProduct(page: Page) {
  const title = `โคมไฟตรวจ ${rand()}`;
  await page.goto("/seller/products/new");
  await page.getByLabel("ชื่อสินค้า").fill(title);
  await page.getByLabel("รายละเอียดสินค้า").fill("สินค้าทดสอบการตรวจของผู้ดูแลระบบ");
  await page.getByTestId("category-select").selectOption({ label: "เสื้อผ้าผู้ชาย" });
  await page.getByTestId("product-save").click();
  await expect(page).toHaveURL(/\/seller\/products\/[0-9a-f-]{36}$/);
  await page.getByTestId("image-input").setInputFiles({ name: "lamp.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("image-item")).toHaveAttribute("data-status", "ready", { timeout: 20_000 });
  await page.getByTestId("add-variant").click();
  const dialog = page.getByTestId("variant-form");
  await dialog.getByLabel("SKU").fill(`E2E-ADM-${rand()}`.toUpperCase());
  await dialog.getByLabel("สี", { exact: true }).fill("ขาว");
  await dialog.getByLabel("ขนาด").fill("M");
  await dialog.getByLabel("ราคาขาย (บาท)").fill("900");
  await dialog.getByLabel("สต็อกเริ่มต้น").fill("5");
  await page.getByTestId("variant-save").click();
  await expect(page.getByTestId("variant-row")).toHaveCount(1);
  return title;
}

test("customers cannot open the admin area", async ({ page, context }) => {
  await createVerifiedUser(context, "notadmin");
  await page.goto("/admin");
  await expect(page.getByTestId("no-access")).toBeVisible();
});

test("product review before sale; suspending a store hides it until reinstated", async ({ page, context, browser }) => {
  test.slow();
  test.setTimeout(240_000);
  await openStore(context, browser);
  const title = await draftProduct(page);
  const productUrl = page.url();

  // The seller submits; nothing is on sale yet
  await page.getByTestId("publish").click();
  await expect(page.getByTestId("product-status")).toContainText("รอตรวจ");
  await expect(page.getByTestId("review-pending")).toBeVisible();

  // The admin finds it in the review queue and approves it
  const adminCtx = await adminSession(browser);
  const admin = await adminCtx.newPage();
  await admin.goto("/admin/products");
  await admin.locator(`[data-testid=admin-product][data-title="${title}"]`).getByRole("link").click();
  await expect(admin.getByRole("heading", { level: 1 })).toHaveText(title);
  await admin.getByTestId("product-approve").click();
  await expect(admin.getByTestId("product-status")).toContainText("ขายอยู่");

  // A shopper can open it now
  await page.goto(productUrl);
  await expect(page.getByTestId("product-status")).toContainText("วางขาย");
  const href = (await page.getByTestId("view-in-store").getAttribute("href"))!;
  const shopperCtx = await otherSession(browser);
  const shop = await shopperCtx.newPage();
  await shop.goto(href);
  await expect(shop.getByRole("heading", { level: 1 })).toHaveText(title);

  // Suspend the store: its products leave the store front
  await admin.getByRole("link", { name: /ร้านตรวจ/ }).click();
  await expect(admin).toHaveURL(/\/admin\/stores\/[0-9a-f-]{36}$/);
  await admin.getByTestId("store-suspend").click();
  await admin.getByTestId("store-suspend-reason").fill("ทดสอบการระงับร้าน");
  await admin.getByTestId("store-suspend-confirm").click();
  await expect(admin.getByTestId("store-status")).toContainText("ถูกระงับ");
  await expect(admin.getByTestId("store-suspended-reason")).toContainText("ทดสอบการระงับร้าน");
  expect((await shop.goto(href))?.status()).toBe(404);

  // Reinstate: it is back
  await admin.getByTestId("store-reinstate").click();
  await admin.getByTestId("store-reinstate-confirm").click();
  await expect(admin.getByTestId("store-status")).toContainText("เปิดอยู่");
  await shop.goto(href);
  await expect(shop.getByRole("heading", { level: 1 })).toHaveText(title);

  // Every step is in the audit log
  await admin.goto("/admin/audit?action=store.");
  await expect(admin.locator("[data-testid=audit-row][data-action='store.suspend']").first()).toBeVisible();
  await expect(admin.locator("[data-testid=audit-row][data-action='store.reinstate']").first()).toBeVisible();
  await adminCtx.close();
  await shopperCtx.close();
});

test("an admin records a payout the seller sees; the dashboard shows the numbers", async ({ page, context, browser }) => {
  test.slow();
  const storeId = await openStore(context, browser);
  // ฿500 already available (as if released after the return window)
  await withDb(
    (sql) => sql`insert into seller_ledger_entries (store_id, type, bucket, amount, note) values (${storeId}, 'adjustment', 'available', 50000, 'e2e opening balance')`,
  );

  const adminCtx = await adminSession(browser);
  const admin = await adminCtx.newPage();
  await admin.goto("/admin");
  await expect(admin.getByTestId("kpi-netSales")).toBeVisible();
  await expect(admin.getByTestId("sales-chart")).toBeVisible();

  await admin.goto(`/admin/stores/${storeId}`);
  await expect(admin.getByTestId("store-available")).toContainText("500.00");
  await admin.getByTestId("payout-open").click();
  await admin.getByTestId("payout-amount").fill("120");
  await admin.getByTestId("payout-reference").fill(`E2E-TRF-${rand()}`);
  await admin.getByTestId("payout-confirm").click();
  await expect(admin.getByTestId("payout-row")).toHaveCount(1);
  await expect(admin.getByTestId("store-available")).toContainText("380.00");

  await page.goto("/seller/finance");
  await expect(page.getByTestId("finance-available")).toContainText("380.00");

  await admin.goto("/admin/audit?action=payout.");
  await expect(admin.locator("[data-testid=audit-row][data-action='payout.record']").first()).toBeVisible();
  await adminCtx.close();
});
