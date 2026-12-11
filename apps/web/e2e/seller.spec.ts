import { adminSession, createVerifiedUser, expect, otherSession, test } from "./helpers";

/**
 * Seller Center (Phase 5A): apply at /sell → an admin approves → the seller adds a product
 * with pictures and variants, publishes it, and shoppers can buy it; stock changes and CSV
 * imports. Each project (desktop, mobile) opens its own store.
 */

/** 2×2 red PNG made with sharp. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAE0lEQVQImWP4z8DwnwGM/zMwAAAf7gP9qS/A4gAAAABJRU5ErkJggg==", "base64");
const rand = () => Math.random().toString(36).slice(2, 8);
const sku = (tag: string) => `E2E-${tag}-${rand()}`.toUpperCase();

/** Applies through the API and has an admin approve it: a ready store for tests that start there. */
async function openStore(context: import("@playwright/test").BrowserContext, browser: import("@playwright/test").Browser, tag: string) {
  await createVerifiedUser(context, tag);
  const slug = `e2e-${tag}-${rand()}`;
  const applied = await context.request.post("/api/seller-applications", {
    data: { storeName: `ร้าน E2E ${tag}`, storeSlug: slug, description: "", contactPhone: "0812345678", businessType: "individual" },
  });
  expect(applied.ok()).toBeTruthy();
  const admin = await adminSession(browser);
  expect((await admin.request.post(`/api/admin/seller-applications/${(await applied.json()).id}/approve`)).ok()).toBeTruthy();
  await admin.close();
  return slug;
}

test("apply, get approved, publish a product and shoppers can buy it", async ({ page, context, browser }) => {
  test.slow();
  await createVerifiedUser(context, "seller");
  const storeSlug = `e2e-store-${rand()}`;
  const title = `สินค้า E2E ${rand()}`;

  // Apply
  await page.goto("/sell");
  const form = page.getByTestId("apply-form");
  await form.getByLabel("ชื่อร้าน").fill("ร้านทดสอบ E2E");
  await form.getByLabel("ลิงก์ร้าน").fill(storeSlug);
  await form.getByLabel("เบอร์ติดต่อ").fill("0812345678");
  await page.getByTestId("apply-submit").click();
  await expect(page.getByTestId("sell-pending")).toBeVisible();

  // A customer cannot open Seller Center yet
  await page.goto("/seller");
  await expect(page.getByTestId("no-access")).toBeVisible();

  // An admin approves
  const admin = await adminSession(browser);
  const adminPage = await admin.newPage();
  await adminPage.goto("/admin/seller-applications");
  const row = adminPage.locator(`[data-testid=application-row][data-slug="${storeSlug}"]`);
  await row.getByTestId("approve").click();
  await expect(row).toHaveCount(0);
  await admin.close();

  // The seller now has Seller Center
  await page.goto("/sell");
  await page.getByTestId("sell-approved").getByRole("link").click();
  await expect(page.getByTestId("seller-store-name")).toHaveText("ร้านทดสอบ E2E");

  // New draft product
  await page.goto("/seller/products/new");
  await page.getByLabel("ชื่อสินค้า").fill(title);
  await page.getByLabel("รายละเอียดสินค้า").fill("สินค้าทดสอบจาก Playwright");
  await page.getByTestId("category-select").selectOption({ label: "เสื้อผ้าผู้ชาย" });
  await page.getByTestId("product-save").click();
  await expect(page).toHaveURL(/\/seller\/products\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("publish-issues")).toBeVisible();
  await expect(page.getByTestId("publish")).toBeDisabled();

  // Picture → thumbnail from the worker
  await page.getByTestId("image-input").setInputFiles({ name: "red.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("image-item")).toHaveAttribute("data-status", "ready", { timeout: 20_000 });

  // Two variants
  const skus = [sku("M"), sku("L")];
  for (const [i, size] of ["M", "L"].entries()) {
    await page.getByTestId("add-variant").click();
    const dialog = page.getByTestId("variant-form");
    await dialog.getByLabel("SKU").fill(skus[i]!);
    await dialog.getByLabel("สี", { exact: true }).fill("ดำ");
    await dialog.getByLabel("ขนาด").fill(size);
    await dialog.getByLabel("ราคาขาย (บาท)").fill("249");
    await dialog.getByLabel("สต็อกเริ่มต้น").fill("5");
    await page.getByTestId("variant-save").click();
    await expect(page.getByTestId("variant-row")).toHaveCount(i + 1);
  }

  // Stock: set the first variant to 3
  await page.locator(`[data-testid=variant-row][data-sku="${skus[0]}"]`).getByTestId("adjust-stock").click();
  await page.getByTestId("stock-form").getByLabel("จำนวน", { exact: true }).fill("3");
  await page.getByTestId("stock-save").click();
  await expect(page.locator(`[data-testid=variant-row][data-sku="${skus[0]}"]`).getByTestId("variant-available")).toHaveText("3");

  // Publish
  await expect(page.getByTestId("publish-issues")).toHaveCount(0);
  await page.getByTestId("publish").click();
  await expect(page.getByTestId("product-status")).toContainText("วางขาย");
  const href = await page.getByTestId("view-in-store").getAttribute("href");

  // A shopper finds it and adds it to the cart
  const shopper = await otherSession(browser);
  const shop = await shopper.newPage();
  await shop.goto(href!);
  await expect(shop.getByRole("heading", { level: 1 })).toHaveText(title);
  await shop.getByTestId("add-to-cart").click();
  await expect(shop.getByText(/เพิ่มลงตะกร้าแล้ว|ในตะกร้า/).first()).toBeVisible();
  await shopper.close();
});

test("CSV import creates drafts and reports the bad row", async ({ page, context, browser }) => {
  test.slow();
  await openStore(context, browser, "csv");
  const handle = `e2e-csv-${rand()}`;
  const csv = [
    "handle,title,category,brand,description,sku,color,size,price,compare_at,stock",
    `${handle},เสื้อนำเข้า E2E,men-clothing,,,${sku("A")},ดำ,M,199,290,10`,
    `${handle},เสื้อนำเข้า E2E,men-clothing,,,${sku("B")},ดำ,L,199,290,4`,
    `${handle},เสื้อนำเข้า E2E,no-such-category,,,${sku("C")},ขาว,M,abc,,1`,
  ].join("\n");

  await page.goto("/seller/imports");
  await page.getByTestId("import-input").setInputFiles({ name: "products.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  const run = page.getByTestId("import-row").first();
  await expect(run).toHaveAttribute("data-status", "completed", { timeout: 30_000 });
  await expect(run.getByTestId("import-summary")).toContainText("สร้างใหม่ 2");
  await run.getByText(/ดูข้อผิดพลาด/).click();
  await expect(run.getByTestId("import-errors")).toContainText("แถว 4 (category)");
  const report = await page.request.get((await run.getByTestId("errors-csv").getAttribute("href"))!);
  expect(report.ok()).toBeTruthy();
  expect(await report.text()).toContain("4,price");

  await page.goto("/seller/products?status=draft");
  await expect(page.getByTestId("seller-product-row").filter({ hasText: "เสื้อนำเข้า E2E" })).toHaveCount(1);
});

test("Seller Center and admin pages turn customers away", async ({ page, context }) => {
  await createVerifiedUser(context, "customer");
  for (const path of ["/seller", "/seller/products", "/admin/seller-applications"]) {
    await page.goto(path);
    await expect(page.getByTestId("no-access")).toBeVisible();
  }
  const res = await page.request.get("/seller");
  // Production sends "private, no-store" (proxy.ts); next dev rewrites it to no-cache
  expect(res.headers()["cache-control"]).toMatch(/no-store|no-cache/);
});
