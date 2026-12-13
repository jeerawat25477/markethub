import { expect, type Page, test } from "@playwright/test";
import { createVerifiedUser } from "./helpers";

/**
 * Phase 1 (internship step 2.4, product pages): real data from Postgres via the API.
 * Relies on the deterministic dev seed (`bun run db:seed`).
 */

const amounts = (page: Page) =>
  page.getByTestId("product-card").getByTestId("price").evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.amount)));

/** The filter panel the user can see: the sidebar on desktop, the drawer on mobile. */
async function filters(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: "ตัวกรอง" }).click();
  return page.getByTestId("filters").filter({ visible: true });
}

test("search in Thai, filter by price, sort, and keep it all in the URL", async ({ page, isMobile }) => {
  await page.goto("/");
  const box = page.getByRole("combobox", { name: "ค้นหาสินค้า" });
  await box.fill("เสื้อ");
  await expect(page.getByRole("option", { name: "เสื้อยืดคอกลม Cotton 100%" })).toBeVisible();
  await box.press("Enter");

  await expect(page).toHaveURL(/\/search\?q=%E0%B9%80%E0%B8%AA%E0%B8%B7%E0%B9%89%E0%B8%AD$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ผลการค้นหา “เสื้อ”");
  const all = Number(await page.getByTestId("result-count").getAttribute("data-total"));
  expect(all).toBeGreaterThan(4);

  const panel = await filters(page, isMobile);
  await panel.getByLabel("สูงสุด").fill("500");
  await panel.getByRole("button", { name: "ใช้" }).click();
  await expect(page).toHaveURL(/max=500/);
  const filtered = Number(await page.getByTestId("result-count").getAttribute("data-total"));
  expect(filtered).toBeLessThan(all);
  for (const a of await amounts(page)) expect(a).toBeLessThanOrEqual(50_000);

  await page.getByRole("combobox", { name: "เรียงตาม" }).click();
  await page.getByRole("option", { name: "ราคา: ต่ำ → สูง" }).click();
  await expect(page).toHaveURL(/max=500.*sort=price_asc/);
  await expect(async () => {
    const prices = await amounts(page);
    expect(prices.length).toBe(filtered);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  }).toPass();

  // Filters live in the URL: going back restores the previous state
  await page.goBack();
  await expect(page).toHaveURL(/max=500$/);
  await expect(page.getByTestId("result-count")).toHaveAttribute("data-total", String(filtered));
});

test("choosing a variant updates price, stock and the URL; the product shows up in recently viewed", async ({ page }) => {
  await page.goto("/p/nova-a5-smartphone");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("สมาร์ทโฟน Nova A5 จอ 6.5 นิ้ว");
  const price = page.getByTestId("price").first();
  await expect(price).toHaveAttribute("data-amount", "599000");

  await page.getByRole("radio", { name: "256GB" }).click();
  await expect(price).toHaveAttribute("data-amount", "699000");
  await expect(page).toHaveURL(/variant=NM-NOVA-A5-SMARTPHONE-02/);

  await page.getByRole("radio", { name: "ฟ้า" }).click();
  await page.getByRole("radio", { name: "128GB" }).click();
  await expect(price).toHaveAttribute("data-amount", "599000");
  await expect(page.getByTestId("stock")).toHaveText("เหลือ 4 ชิ้น");

  // A reload keeps the chosen variant
  await page.reload();
  await expect(page.getByTestId("sku")).toHaveText("NM-NOVA-A5-SMARTPHONE-03");

  await page.goto("/");
  await expect(page.getByTestId("recently-viewed").getByRole("link", { name: "สมาร์ทโฟน Nova A5 จอ 6.5 นิ้ว" })).toBeVisible();
});

test("category menu works from the keyboard", async ({ page, isMobile }) => {
  test.skip(isMobile, "the mobile drawer is covered by the next test");
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "หมวดหมู่สินค้า" });
  await nav.getByRole("button", { name: "แฟชั่น" }).focus();
  await page.keyboard.press("Enter");
  // The panel is portalled outside <nav>
  const link = page.getByRole("link", { name: "เสื้อผ้าผู้ชาย", exact: true });
  await expect(link).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(link).toBeHidden();

  await page.keyboard.press("Enter");
  await link.click();
  await expect(page).toHaveURL(/\/c\/men-clothing$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("เสื้อผ้าผู้ชาย");
});

test("mobile drawer lists categories", async ({ page, isMobile }) => {
  test.skip(!isMobile, "desktop uses the category bar");
  await page.goto("/");
  await page.getByRole("button", { name: "เมนู" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "หูฟังและลำโพง" }).click();
  await expect(page).toHaveURL(/\/c\/audio$/);
  await expect(page.getByTestId("product-card").first()).toBeVisible();
});

test("unknown products and categories are 404s", async ({ page }) => {
  expect((await page.goto("/p/does-not-exist"))?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "ไม่พบสินค้านี้" })).toBeVisible();
  expect((await page.goto("/c/does-not-exist"))?.status()).toBe(404);
});

test("a second search from the results page updates the tab title", async ({ page, context }) => {
  await createVerifiedUser(context, "title");
  for (const [path, label, title] of [
    ["/search?q=cotton", "ค้นหาสินค้า", (q: string) => `ผลการค้นหา “${q}”`],
    ["/en/search?q=cotton", "Search products", (q: string) => `Results for “${q}”`],
  ] as const) {
    await page.goto(path);
    await expect(page).toHaveTitle(title("cotton"));
    const box = page.getByRole("combobox", { name: label });
    await box.fill("polo");
    await box.press("Enter");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title("polo"));
    // Client navigation that changes only ?q= — Next reuses the cached <head> here
    await expect(page).toHaveTitle(title("polo"));
  }
});

test("an empty search explains itself and offers a way out", async ({ page }) => {
  await page.goto("/search?q=zzzxxyy");
  await expect(page.getByRole("heading", { name: "ไม่พบสินค้าที่ตรงกับเงื่อนไข" })).toBeVisible();
});
