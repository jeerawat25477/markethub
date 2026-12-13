import type { Browser, BrowserContext, Page } from "@playwright/test";
import { adminSession, createVerifiedUser, expect, otherSession, test, withDb, submitAndApprove } from "./helpers";

/**
 * Phase 5B: a seller makes a coupon → a shopper uses it in the cart and pays → the seller
 * sees the bell and the order, packs and ships it with a tracking number → the shopper sees
 * the tracking and confirms receipt → the order is completed. Each project opens its own store.
 */

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAE0lEQVQImWP4z8DwnwGM/zMwAAAf7gP9qS/A4gAAAABJRU5ErkJggg==", "base64");
const rand = () => Math.random().toString(36).slice(2, 8);

async function openStore(context: BrowserContext, browser: Browser) {
  await createVerifiedUser(context, "shipper");
  const applied = await context.request.post("/api/seller-applications", {
    data: { storeName: `ร้านส่งของ ${rand()}`, storeSlug: `e2e-ship-${rand()}`, description: "", contactPhone: "0812345678", businessType: "individual" },
  });
  expect(applied.ok()).toBeTruthy();
  const admin = await adminSession(browser);
  expect((await admin.request.post(`/api/admin/seller-applications/${(await applied.json()).id}/approve`)).ok()).toBeTruthy();
  await admin.close();
}

/** One product at ฿600 with 10 in stock (threshold 5 by default), published; returns its page. */
async function publishProduct(page: Page, browser: Browser) {
  await page.goto("/seller/products/new");
  await page.getByLabel("ชื่อสินค้า").fill(`กระเป๋า E2E ${rand()}`);
  await page.getByLabel("รายละเอียดสินค้า").fill("สินค้าทดสอบคูปองและการจัดส่ง");
  await page.getByTestId("category-select").selectOption({ label: "เสื้อผ้าผู้ชาย" });
  await page.getByTestId("product-save").click();
  await expect(page).toHaveURL(/\/seller\/products\/[0-9a-f-]{36}$/);
  await page.getByTestId("image-input").setInputFiles({ name: "red.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("image-item")).toHaveAttribute("data-status", "ready", { timeout: 20_000 });
  await page.getByTestId("add-variant").click();
  const dialog = page.getByTestId("variant-form");
  await dialog.getByLabel("SKU").fill(`E2E-SHIP-${rand()}`.toUpperCase());
  await dialog.getByLabel("สี", { exact: true }).fill("ดำ");
  await dialog.getByLabel("ขนาด").fill("M");
  await dialog.getByLabel("ราคาขาย (บาท)").fill("600");
  await dialog.getByLabel("สต็อกเริ่มต้น").fill("7");
  await page.getByTestId("variant-save").click();
  await expect(page.getByTestId("variant-row")).toHaveCount(1);
  await submitAndApprove(page, browser);
  return (await page.getByTestId("view-in-store").getAttribute("href"))!;
}

test("coupon in the cart → pay → seller packs and ships → shopper confirms receipt", async ({ page, context, browser }) => {
  test.slow();
  test.setTimeout(240_000);
  await openStore(context, browser);
  const productHref = await publishProduct(page, browser);
  const code = `E2E${rand().toUpperCase()}`;

  // Seller makes a ฿100-off coupon with a ฿500 minimum
  await page.goto("/seller/coupons");
  await page.getByTestId("new-coupon").click();
  await page.getByTestId("coupon-code").fill(code);
  await page.getByTestId("coupon-amount").fill("100");
  await page.getByLabel("ยอดซื้อขั้นต่ำในร้าน (บาท)").fill("500");
  await page.getByTestId("coupon-save").click();
  await expect(page.locator(`[data-testid=coupon-row][data-code="${code}"]`)).toContainText("ใช้ได้");

  // Shopper adds the product and tries a wrong code, then the real one
  const shopper = await otherSession(browser);
  const shop = await shopper.newPage();
  await createVerifiedUser(shopper, "buyer");
  const address = await shopper.request.post("/api/account/addresses", {
    data: { recipientName: "ผู้รับ คูปอง", phone: "0812345678", line1: "99/1 ถนนสีลม", subdistrictId: 100402, postalCode: "10500", isDefault: true },
  });
  expect(address.status()).toBe(201);
  await shop.goto(productHref);
  await shop.getByTestId("add-to-cart").click();
  await expect(shop.getByTestId("cart-count")).toHaveText("1");
  await shop.goto("/cart");
  // The cart streams in: a hidden copy may exist for a moment (techContext: Suspense)
  await shop.getByTestId("coupon-input").first().fill("NOPE-0000");
  await shop.getByTestId("coupon-apply").first().click();
  await expect(shop.getByTestId("coupon-error")).toHaveText("ไม่พบโค้ดนี้ในร้านนี้");
  await shop.getByTestId("coupon-input").first().fill(code.toLowerCase());
  await shop.getByTestId("coupon-apply").first().click();
  await expect(shop.getByTestId("coupon-discount")).toHaveAttribute("data-amount", "10000");
  await expect(shop.getByTestId("summary-coupon")).toContainText("100");

  // Checkout keeps the coupon; the mock gateway charges the total the page shows
  await shop.getByTestId("checkout").first().click(); // a streamed copy may linger hidden (techContext)
  await expect(shop).toHaveURL(/\/checkout\/[0-9a-f-]{36}$/);
  await expect(shop.getByTestId("checkout-coupon")).toHaveAttribute("data-amount", "10000");
  const total = Number(await shop.getByTestId("checkout-total").getAttribute("data-amount"));
  await shop.getByTestId("place-order").click();
  await expect(shop).toHaveURL(/\/pay\/mock\//);
  await expect(shop.getByTestId("mock-amount")).toHaveAttribute("data-amount", String(total));
  await shop.getByTestId("mock-succeed").click();
  await expect(shop.getByTestId("order-thanks")).toBeVisible({ timeout: 20_000 });
  await expect(shop.getByTestId("order-coupon")).toContainText(code);
  const orderUrl = shop.url().replace("?placed=1", "");
  const number = (await shop.getByTestId("order-number").textContent())!.replace("เลขที่ ", "");

  // Seller: bell, overview count, the order under "to pack"
  await page.goto("/seller");
  await expect(page.getByTestId("unread-badge")).toBeVisible();
  await expect(page.getByTestId("waiting-to_pack")).toContainText("1");
  await page.goto("/seller/notifications");
  await expect(page.locator("[data-testid=notification][data-type='order.new']")).toContainText(number);
  await page.getByTestId("mark-all-read").click();
  await expect(page.getByTestId("unread-badge")).toHaveCount(0);
  await page.goto("/seller/orders");
  await page.getByTestId("seller-order-row").filter({ hasText: number }).click();
  await expect(page.getByTestId("seller-order-number")).toHaveText(number);

  // Pack, then ship with a tracking number
  await page.getByTestId("pack").click();
  await expect(page.getByTestId("ship")).toBeVisible();
  await page.getByTestId("ship").click();
  await page.getByTestId("carrier").selectOption("kerry");
  await page.getByTestId("tracking-input").fill("KER-1234567");
  await page.getByTestId("ship-confirm").click();
  await expect(page.getByTestId("tracking-number")).toHaveText("KER-1234567");

  // Shopper sees the tracking and confirms receipt → the order is completed
  await shop.goto(orderUrl);
  await expect(shop.getByTestId("tracking-number")).toHaveText("KER-1234567");
  await shop.getByTestId("confirm-receipt").click();
  await shop.getByTestId("confirm-receipt-yes").click();
  await expect(shop.getByTestId("order-status")).toHaveAttribute("data-status", "completed");
  await expect(shop.getByTestId("confirm-receipt")).toHaveCount(0);
  await shopper.close();

  // The coupon counts one redemption
  const used = await withDb((sql) => sql`select used_count from coupons where code = ${code}`);
  expect(used[0]?.used_count).toBe(1);
});
