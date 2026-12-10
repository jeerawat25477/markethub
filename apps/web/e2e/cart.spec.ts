import type { Page } from "@playwright/test";
import { createVerifiedUser, expect, otherSession, PASSWORD, test } from "./helpers";

/** Phase 3: cart and wishlist work for real (guest → member merge, badge, stock and price checks). */

const TEE = "/p/cotton-crew-tee";
const WHITE_S = `${TEE}?variant=SC-COTTON-CREW-TEE-01`;
const BLACK_S = `${TEE}?variant=SC-COTTON-CREW-TEE-05`;
const GREY_L_SOLD_OUT = `${TEE}?variant=SC-COTTON-CREW-TEE-15`;

async function addFromProductPage(page: Page, url: string, quantity = 1) {
  await page.goto(url);
  const badge = page.getByTestId("cart-count");
  await expect(badge).toHaveText(/^\d+$/); // loaded in the browser after hydration
  const before = Number(await badge.textContent());
  if (quantity > 1) await page.getByLabel("จำนวน", { exact: true }).selectOption(String(quantity));
  await page.getByTestId("add-to-cart").click();
  await expect(page.getByText("เพิ่มลงตะกร้าแล้ว")).toBeVisible();
  // The badge changes at once, without a reload
  await expect(badge).toHaveText(String(before + quantity));
}

async function signIn(page: Page, email: string) {
  await page.getByLabel("อีเมล").fill(email);
  await page.getByLabel("รหัสผ่าน", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
}

test("guest: add from the product page, change quantity, remove", async ({ page }) => {
  await page.goto(WHITE_S);
  await expect(page.getByTestId("cart-count")).toHaveText("0");
  await addFromProductPage(page, WHITE_S, 2);

  await page.getByRole("button", { name: "ดูตะกร้า" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  const group = page.getByTestId("cart-group");
  await expect(group).toHaveCount(1);
  await expect(group.getByRole("heading")).toHaveText("ร้าน สยามสไตล์");
  const line = page.getByTestId("cart-line");
  await expect(line).toContainText("สี: ขาว · ขนาด: S");
  await expect(line.getByTestId("line-quantity")).toHaveText("2");
  const total = page.getByTestId("summary-total");
  const unit = Number(await total.getAttribute("data-amount")) / 2;

  await line.getByRole("button", { name: /^เพิ่มจำนวน/ }).click();
  await expect(line.getByTestId("line-quantity")).toHaveText("3");
  await expect(total).toHaveAttribute("data-amount", String(unit * 3));
  await expect(page.getByTestId("cart-count")).toHaveText("3");

  await line.getByRole("button", { name: /^ลบ .* ออกจากตะกร้า$/ }).click();
  await expect(page.getByTestId("cart-empty")).toBeVisible();
  await expect(page.getByTestId("cart-count")).toHaveText("0");
});

test("guest cart joins the member cart on sign-in: nothing lost, nothing duplicated", async ({ page, browser }) => {
  test.slow(); // two sessions and several page loads
  // A member who already has one white S in their cart
  const setup = await otherSession(browser);
  const { email } = await createVerifiedUser(setup, "cart-merge");
  const memberPage = await setup.newPage();
  await addFromProductPage(memberPage, WHITE_S, 1);
  await setup.close();

  // The same person, signed out on another device, adds more as a guest
  await addFromProductPage(page, WHITE_S, 2);
  await addFromProductPage(page, BLACK_S, 1);

  await page.goto("/sign-in?next=%2Fcart");
  await signIn(page, email);
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByTestId("cart-count")).toHaveText("4");
  const lines = page.getByTestId("cart-line");
  await expect(lines).toHaveCount(2);
  await expect(lines.filter({ hasText: "สี: ขาว · ขนาด: S" }).getByTestId("line-quantity")).toHaveText("3");
  await expect(lines.filter({ hasText: "สี: ดำ · ขนาด: S" }).getByTestId("line-quantity")).toHaveText("1");

  // Still there after a reload: it is the member's cart on the server now
  await page.reload();
  await expect(lines).toHaveCount(2);
});

test("wishlist: a guest is sent to sign in, then saves and moves the item to the cart", async ({ page, browser }) => {
  test.slow();
  const setup = await otherSession(browser);
  const { email } = await createVerifiedUser(setup, "wishlist");
  await setup.close();

  await page.goto(BLACK_S);
  await page.getByTestId("wishlist-toggle").click();
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await signIn(page, email);
  await expect(page).toHaveURL(/variant=SC-COTTON-CREW-TEE-05/);

  const heart = page.getByTestId("wishlist-toggle");
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");

  await page.goto("/account/wishlist");
  const item = page.getByTestId("wishlist-item");
  await expect(item).toHaveCount(1);
  await expect(item).toContainText("สี: ดำ · ขนาด: S");
  await item.getByRole("button", { name: "ย้ายลงตะกร้า" }).click();
  await expect(page.getByTestId("wishlist-empty")).toBeVisible();
  await expect(page.getByTestId("cart-count")).toHaveText("1");
});

test("a sold-out variant cannot be added", async ({ page }) => {
  await page.goto(GREY_L_SOLD_OUT);
  await expect(page.getByTestId("stock")).toHaveText("สินค้าหมด");
  await expect(page.getByTestId("add-to-cart")).toBeDisabled();
  await expect(page.getByTestId("quantity")).toHaveCount(0);
});

test("the cart page is never stored by shared caches", async ({ page }) => {
  const res = await page.goto("/cart");
  const cacheControl = res?.headers()["cache-control"] ?? "";
  expect(cacheControl).toMatch(/no-store|no-cache/);
  expect(cacheControl).not.toMatch(/public|s-maxage/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ตะกร้าสินค้า");
});
