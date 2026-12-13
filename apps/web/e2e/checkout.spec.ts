import type { APIRequestContext, Page } from "@playwright/test";
import { createVerifiedUser, expect, test } from "./helpers";

/**
 * Phase 4 (MVP, ข้อ 2.4): search → product → cart → checkout → mock payment → order,
 * with stock checked through the API. Each test uses a fresh verified user.
 */

const TEE = "cotton-crew-tee";
const SILOM = { subdistrictId: 100402, postalCode: "10500" };

async function addAddress(request: APIRequestContext, recipientName: string, isDefault = false) {
  const res = await request.post("/api/account/addresses", {
    data: { recipientName, phone: "0812345678", line1: "99/1 ถนนสีลม", ...SILOM, isDefault },
  });
  expect(res.status()).toBe(201);
}

/** Units of a variant available now, straight from the API (the PDP caches product data for 60 s). */
async function available(request: APIRequestContext, sku: string) {
  const res = await request.get(`/api/catalog/products/${TEE}`);
  const product = (await res.json()) as { variants: { sku: string; available: number }[] };
  return product.variants.find((v) => v.sku === sku)!.available;
}

const badge = (page: Page) => page.getByTestId("cart-count");

/** Desktop and mobile run at the same time: tests that count stock use a variant each. */
const perProject = <T,>(desktop: T, mobile: T) => (test.info().project.name === "mobile" ? mobile : desktop);

test("search → product → cart → checkout → pay → order, and stock goes down", async ({ page, context }) => {
  test.slow(); // many pages on next dev
  await createVerifiedUser(context, "checkout");
  await addAddress(context.request, "ผู้รับ หลัก", true);
  await addAddress(context.request, "ผู้รับ ที่ทำงาน");
  // ดำ / L on desktop, ดำ / XL on mobile
  const { sku, size } = perProject({ sku: "SC-COTTON-CREW-TEE-07", size: "L" }, { sku: "SC-COTTON-CREW-TEE-08", size: "XL" });
  const before = await available(context.request, sku);

  // Search → product
  await page.goto("/");
  const box = page.getByRole("combobox", { name: "ค้นหาสินค้า" });
  await box.fill("เสื้อยืด");
  await box.press("Enter");
  await page.getByRole("link", { name: "เสื้อยืดคอกลม Cotton 100%" }).first().click();
  await expect(page).toHaveURL(/\/p\/cotton-crew-tee/);

  // Choose black and the project's size, 2 units, add to cart
  await page.getByRole("radio", { name: "ดำ" }).click();
  await page.getByRole("radio", { name: size, exact: true }).click();
  await expect(page.getByTestId("sku")).toHaveText(sku);
  await expect(badge(page)).toHaveText(/^\d+$/);
  await page.getByLabel("จำนวน", { exact: true }).selectOption("2");
  await page.getByTestId("add-to-cart").click();
  await expect(badge(page)).toHaveText("2");

  // Cart → checkout
  await page.goto("/cart");
  await page.getByTestId("checkout").first().click(); // a streamed copy may linger hidden (techContext)
  await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]{36}$/);
  const options = page.getByTestId("address-option");
  await expect(options).toHaveCount(2);
  await options.filter({ hasText: "ผู้รับ ที่ทำงาน" }).getByRole("radio").click();
  await expect(options.filter({ hasText: "ผู้รับ ที่ทำงาน" }).getByRole("radio")).toBeChecked();

  await page.getByTestId("shipping-express").getByRole("radio").click();
  await expect(page.getByTestId("shipping-express").getByRole("radio")).toBeChecked();
  await expect(page.getByTestId("checkout-shipping")).toHaveAttribute("data-amount", "8000");
  const total = Number(await page.getByTestId("checkout-total").getAttribute("data-amount"));
  await expect(page.getByTestId("checkout-vat")).toContainText("7%");

  // Place → mock gateway → success
  await page.getByTestId("place-order").click();
  await expect(page).toHaveURL(/\/pay\/mock\/mock_/);
  await expect(page.getByTestId("mock-badge")).toBeVisible();
  await expect(page.getByTestId("mock-amount")).toHaveAttribute("data-amount", String(total));
  await page.getByTestId("mock-succeed").click();

  await expect(page).toHaveURL(/\/account\/orders\/[0-9a-f-]{36}\?placed=1$/);
  await expect(page.getByTestId("order-thanks")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("order-status")).toHaveAttribute("data-status", "paid");
  await expect(badge(page)).toHaveText("0"); // the header follows at once, without a page load
  await expect(page.getByText("ผู้รับ ที่ทำงาน")).toBeVisible();
  const number = (await page.getByTestId("order-number").textContent())!.replace("เลขที่ ", "");

  await page.goto("/account/orders");
  await expect(page.getByTestId("order-row").first()).toContainText(number);
  await expect(badge(page)).toHaveText("0"); // bought lines left the cart
  expect(await available(context.request, sku)).toBe(before - 2);
});

test("Buy Now leaves the cart alone; a failed payment cancels the order", async ({ page, context }) => {
  test.slow();
  await createVerifiedUser(context, "buynow");
  await addAddress(context.request, "ผู้รับ ซื้อเลย", true);
  // กรมท่า / S on desktop, กรมท่า / XL on mobile
  const { sku, size } = perProject({ sku: "SC-COTTON-CREW-TEE-09", size: "S" }, { sku: "SC-COTTON-CREW-TEE-12", size: "XL" });
  const before = await available(context.request, sku);

  await page.goto(`/p/${TEE}?variant=SC-COTTON-CREW-TEE-10`);
  await page.getByTestId("add-to-cart").click();
  await expect(badge(page)).toHaveText("1");

  await page.goto(`/p/${TEE}?variant=${sku}`);
  await page.getByTestId("buy-now").click();
  await expect(page).toHaveURL(/\/checkout\//);
  await expect(page.getByTestId("checkout-line")).toHaveCount(1);
  await expect(page.getByTestId("checkout-line")).toContainText(`สี: กรมท่า · ขนาด: ${size}`);

  await page.getByTestId("place-order").click();
  await expect(page).toHaveURL(/\/pay\/mock\//);
  await page.getByTestId("mock-fail").click();
  await expect(page.getByTestId("order-status")).toHaveAttribute("data-status", "cancelled", { timeout: 20_000 });
  await expect(page.getByTestId("cancel-reason")).toHaveText("การชำระเงินไม่สำเร็จ");
  await expect(badge(page)).toHaveText("1");
  expect(await available(context.request, sku)).toBe(before);
});

test("double-clicking Place order makes one order", async ({ page, context }) => {
  test.slow();
  await createVerifiedUser(context, "double");
  await addAddress(context.request, "ผู้รับ ดับเบิลคลิก", true);
  await page.goto(`/p/${TEE}?variant=SC-COTTON-CREW-TEE-11`);
  await page.getByTestId("buy-now").click();
  await expect(page).toHaveURL(/\/checkout\//);
  await page.getByTestId("place-order").dblclick();
  await expect(page).toHaveURL(/\/pay\/mock\//);
  await page.getByTestId("mock-fail").click();
  await expect(page.getByTestId("order-status")).toBeVisible({ timeout: 20_000 });
  await page.goto("/account/orders");
  await expect(page.getByTestId("order-row")).toHaveCount(1);
});

test("a guest is sent to sign in before checkout; checkout pages are never cached", async ({ page, context }) => {
  test.slow();
  await page.goto(`/p/${TEE}?variant=SC-COTTON-CREW-TEE-13`);
  await page.getByTestId("add-to-cart").click();
  await expect(badge(page)).toHaveText("1");
  await page.goto("/cart");
  await page.getByTestId("checkout").first().click(); // a streamed copy may linger hidden (techContext)
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fcart$/);

  await createVerifiedUser(context, "private");
  await addAddress(context.request, "ผู้รับ แคช", true);
  await page.goto(`/p/${TEE}?variant=SC-COTTON-CREW-TEE-13`);
  await page.getByTestId("buy-now").click();
  await expect(page).toHaveURL(/\/checkout\//);
  const checkout = await page.request.get(new URL(page.url()).pathname);
  expect(checkout.headers()["cache-control"]).toMatch(/no-store|no-cache/); // next dev rewrites it; production keeps "private, no-store"
  await page.getByTestId("place-order").click();
  await expect(page).toHaveURL(/\/pay\/mock\//);
  const pay = await page.request.get(new URL(page.url()).pathname);
  expect(pay.headers()["cache-control"]).toMatch(/no-store|no-cache/); // next dev rewrites it; production keeps "private, no-store"
  await page.getByTestId("mock-fail").click();
  await expect(page.getByTestId("order-status")).toBeVisible({ timeout: 20_000 });
});
