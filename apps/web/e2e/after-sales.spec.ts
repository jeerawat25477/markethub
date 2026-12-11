import type { Browser, BrowserContext, Page } from "@playwright/test";
import { adminSession, createVerifiedUser, expect, otherSession, test, withDb, submitAndApprove } from "./helpers";

/**
 * Phase 6: the shopper cancels one order before the store packs and is refunded; a second
 * order is shipped and received, reviewed (shown on the product page), and one unit goes
 * back through a return (approve → ship back → received → refund). The store sees its money.
 */

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAE0lEQVQImWP4z8DwnwGM/zMwAAAf7gP9qS/A4gAAAABJRU5ErkJggg==", "base64");
const rand = () => Math.random().toString(36).slice(2, 8);

async function openStore(context: BrowserContext, browser: Browser) {
  await createVerifiedUser(context, "aftersale");
  const applied = await context.request.post("/api/seller-applications", {
    data: { storeName: `ร้านหลังการขาย ${rand()}`, storeSlug: `e2e-after-${rand()}`, description: "", contactPhone: "0812345678", businessType: "individual" },
  });
  expect(applied.ok()).toBeTruthy();
  const admin = await adminSession(browser);
  expect((await admin.request.post(`/api/admin/seller-applications/${(await applied.json()).id}/approve`)).ok()).toBeTruthy();
  await admin.close();
}

/** ฿900: above the ฿500 filter the catalog spec counts results for, since both run in parallel. */
async function publishProduct(page: Page, browser: Browser) {
  await page.goto("/seller/products/new");
  await page.getByLabel("ชื่อสินค้า").fill(`หมอนหลังการขาย ${rand()}`);
  await page.getByLabel("รายละเอียดสินค้า").fill("สินค้าทดสอบการยกเลิก คืนสินค้า และรีวิว");
  await page.getByTestId("category-select").selectOption({ label: "เสื้อผ้าผู้ชาย" });
  await page.getByTestId("product-save").click();
  await expect(page).toHaveURL(/\/seller\/products\/[0-9a-f-]{36}$/);
  await page.getByTestId("image-input").setInputFiles({ name: "red.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("image-item")).toHaveAttribute("data-status", "ready", { timeout: 20_000 });
  await page.getByTestId("add-variant").click();
  const dialog = page.getByTestId("variant-form");
  await dialog.getByLabel("SKU").fill(`E2E-AFTER-${rand()}`.toUpperCase());
  await dialog.getByLabel("สี", { exact: true }).fill("ขาว");
  await dialog.getByLabel("ขนาด").fill("L");
  await dialog.getByLabel("ราคาขาย (บาท)").fill("900");
  await dialog.getByLabel("สต็อกเริ่มต้น").fill("20");
  await page.getByTestId("variant-save").click();
  await expect(page.getByTestId("variant-row")).toHaveCount(1);
  await submitAndApprove(page, browser);
  return (await page.getByTestId("view-in-store").getAttribute("href"))!;
}

/** Product → cart → checkout → mock payment succeeds; returns the order page URL and number. */
async function buy(shop: Page, productHref: string, quantity: number) {
  await shop.goto(productHref);
  if (quantity > 1) await shop.getByTestId("quantity").selectOption(String(quantity));
  await shop.getByTestId("add-to-cart").click();
  await expect(shop.getByTestId("cart-count")).toHaveText(String(quantity));
  await shop.goto("/cart");
  await shop.getByTestId("checkout").first().click(); // a streamed copy may linger hidden (techContext)
  await expect(shop).toHaveURL(/\/checkout\/[0-9a-f-]{36}$/);
  await shop.getByTestId("place-order").click();
  await expect(shop).toHaveURL(/\/pay\/mock\//);
  await shop.getByTestId("mock-succeed").click();
  await expect(shop.getByTestId("order-thanks")).toBeVisible({ timeout: 20_000 });
  return { url: shop.url().replace("?placed=1", ""), number: (await shop.getByTestId("order-number").textContent())!.replace("เลขที่ ", "") };
}

test("cancel before packing; receive, review and return one unit; the store sees its money", async ({ page, context, browser }) => {
  test.slow();
  test.setTimeout(300_000);
  await openStore(context, browser);
  const productHref = await publishProduct(page, browser);

  const shopper = await otherSession(browser);
  const shop = await shopper.newPage();
  await createVerifiedUser(shopper, "returner");
  const address = await shopper.request.post("/api/account/addresses", {
    data: { recipientName: "ผู้รับ คืนของ", phone: "0812345678", line1: "9 ถนนพระราม 4", subdistrictId: 100402, postalCode: "10500", isDefault: true },
  });
  expect(address.status()).toBe(201);

  // 1) Cancel before the store packs: refunded at once
  const first = await buy(shop, productHref, 1);
  await shop.goto(first.url);
  await shop.getByTestId("cancel-part").click();
  await shop.getByTestId("cancel-reason-input").fill("สั่งผิดสี");
  await shop.getByTestId("cancel-part-yes").click();
  await expect(shop.getByTestId("part-cancelled")).toContainText("สั่งผิดสี");
  await expect(shop.getByTestId("part-refunded")).toBeVisible();
  await expect(shop.getByTestId("order-status")).toHaveAttribute("data-status", "cancelled");
  await expect(shop.getByTestId("cancel-part")).toHaveCount(0);

  // The store sees it cancelled, with a notice
  await page.goto("/seller/orders?tab=cancelled");
  await expect(page.getByTestId("seller-order-row").filter({ hasText: first.number })).toBeVisible();
  await page.goto("/seller/notifications");
  await expect(page.locator("[data-testid=notification][data-type='order.cancelled']")).toContainText(first.number);

  // 2) A second order of 2: pack, ship, received
  const second = await buy(shop, productHref, 2);
  await page.goto("/seller/orders");
  await page.getByTestId("seller-order-row").filter({ hasText: second.number }).click();
  await page.getByTestId("pack").click();
  await page.getByTestId("ship").click();
  await page.getByTestId("tracking-input").fill("TH12345678");
  await page.getByTestId("ship-confirm").click();
  await expect(page.getByTestId("tracking-number")).toHaveText("TH12345678");
  await expect(page.getByTestId("seller-cancel")).toHaveCount(0);
  await shop.goto(second.url);
  await shop.getByTestId("confirm-receipt").click();
  await shop.getByTestId("confirm-receipt-yes").click();
  await expect(shop.getByTestId("order-status")).toHaveAttribute("data-status", "completed");

  // Review 4 stars → on the product page as a verified purchase
  await shop.getByTestId("review-write").click();
  await shop.locator("label").filter({ has: shop.getByTestId("star-4") }).click();
  await shop.getByTestId("review-body").fill("นุ่มดี ส่งไว");
  await shop.getByTestId("review-save").click();
  await expect(shop.getByTestId("reviewed-link")).toBeVisible();
  await shop.goto(productHref);
  await expect(shop.getByTestId("review").first()).toContainText("นุ่มดี ส่งไว");
  // While the page streams in, the section can exist twice for a moment (hidden copy + swapped in)
  await expect(shop.getByTestId("reviews-average").first()).toContainText("4.0");

  // Return one unit
  await shop.goto(second.url);
  await shop.getByTestId("return-request").click();
  await shop.getByTestId("return-qty").selectOption("1");
  await shop.getByTestId("return-reason").selectOption("damaged");
  await shop.getByTestId("return-send").click();
  await expect(shop.getByTestId("return-card")).toHaveAttribute("data-status", "requested");

  // The store approves
  await page.goto("/seller/returns");
  const ret = page.getByTestId("seller-return").filter({ hasText: second.number });
  await ret.getByTestId("return-approve").click();
  // Approved: the request leaves this tab once the page refreshes
  await expect(page.getByTestId("seller-return").filter({ hasText: second.number })).toHaveCount(0);
  await page.goto("/seller/returns?tab=approved");
  await expect(page.getByTestId("seller-return").filter({ hasText: second.number })).toHaveAttribute("data-status", "approved");

  // The shopper ships it back
  await shop.goto(second.url);
  await shop.getByTestId("return-ship-back").click();
  await shop.getByTestId("return-tracking").fill("RB123456789TH");
  await shop.getByTestId("return-ship-save").click();
  await expect(shop.getByTestId("return-card")).toHaveAttribute("data-status", "shipped_back");

  // The store receives it and the refund goes out
  await page.goto("/seller/returns?tab=shipped_back");
  await page.getByTestId("seller-return").filter({ hasText: second.number }).getByTestId("return-receive").click();
  await page.getByTestId("return-receive-yes").click();
  await expect(page.getByTestId("return-receive-yes")).toHaveCount(0);
  await expect(page.getByTestId("seller-return").filter({ hasText: second.number })).toHaveCount(0);
  await page.goto("/seller/returns?tab=closed");
  await expect(page.getByTestId("seller-return").filter({ hasText: second.number })).toHaveAttribute("data-status", "refunded");
  await shop.goto(second.url);
  await expect(shop.getByTestId("return-card")).toHaveAttribute("data-status", "refunded");
  await expect(shop.getByTestId("part-refunded")).toContainText("900");
  await expect(shop.getByTestId("payment-status")).toContainText("คืนเงินบางส่วน");

  // The store replies to the review once
  await page.goto("/seller/reviews");
  await page.getByTestId("seller-review").first().getByTestId("review-reply").click();
  await page.getByTestId("review-reply-text").fill("ขอบคุณครับ");
  // Wait for the reply to be saved before leaving the page (techContext: click then goto)
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && /\/reviews\/[^/]+\/reply$/.test(r.url()));
  await page.getByTestId("review-reply-send").click();
  expect((await saved).ok()).toBeTruthy();
  await expect(page.getByTestId("review-reply")).toHaveCount(0);
  await page.goto("/seller/reviews?show=all");
  await expect(page.getByTestId("seller-review").first()).toContainText("ขอบคุณครับ");

  // Store money: pending holds the second order net of fee and refund; CSV downloads
  await page.goto("/seller/finance");
  await expect(page.getByTestId("finance-pending")).not.toHaveText(/฿0\.00/);
  await expect(page.getByTestId("finance-entries")).toContainText(second.number);
  const csv = await page.request.get((await page.getByTestId("finance-csv").getAttribute("href"))!);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toContain(second.number);
  await shopper.close();

  // Ledger adds up for both parts
  const bad = await withDb(
    (sql) => sql`
      select so.id from seller_orders so join orders o on o.id = so.order_id where o.number in (${first.number}, ${second.number}) and
        (select coalesce(sum(amount), 0) from seller_ledger_entries e where e.seller_order_id = so.id) <>
        so.total_amount - so.commission_amount
        - (select coalesce(sum(amount), 0) from refunds r where r.seller_order_id = so.id and r.status = 'succeeded')
        + (select coalesce(sum(amount), 0) from seller_ledger_entries e where e.seller_order_id = so.id and e.type = 'commission_reversal')`,
  );
  expect(bad).toHaveLength(0);
});
