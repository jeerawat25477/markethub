import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { adminSession, createVerifiedUser, expect, test } from "./helpers";

/**
 * Phase 8: automated accessibility (axe, WCAG 2.1 A/AA) on the main pages, the keyboard
 * skip link, and the security headers every page carries.
 * Only serious and critical problems fail the test; the rest are printed.
 */

async function expectAccessible(page: Page, name: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const blocking = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  for (const v of violations.filter((x) => !blocking.includes(x))) console.log(`[a11y ${name}] ${v.impact} ${v.id}: ${v.nodes.length} node(s)`);
  expect.soft(
    blocking.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) })),
    `${name}: serious/critical axe violations`,
  ).toEqual([]);
}

test("public pages have no serious accessibility problems", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await expectAccessible(page, "home");

  await page.goto("/search?q=เสื้อ");
  await expect(page.getByTestId("product-card").first()).toBeVisible();
  await expectAccessible(page, "search");

  await page.getByTestId("product-card").first().getByRole("link").first().click();
  await expect(page.getByTestId("add-to-cart")).toBeVisible();
  await expectAccessible(page, "product");

  await page.getByTestId("add-to-cart").click();
  await expect(page.getByTestId("cart-count")).toHaveText(/[1-9]/);
  await page.goto("/cart");
  await expect(page.getByTestId("checkout").first()).toBeVisible();
  await expectAccessible(page, "cart");

  for (const path of ["/c/fashion", "/help", "/sign-in", "/sign-up", "/en"]) {
    await page.goto(path);
    await expectAccessible(page, path);
  }
});

test("account and admin pages have no serious accessibility problems", async ({ page, context, browser, isMobile }) => {
  test.skip(isMobile, "same markup as desktop; one run is enough for the signed-in pages");
  test.setTimeout(120_000);
  await createVerifiedUser(context, "a11y");
  for (const path of ["/account", "/account/orders", "/account/addresses"]) {
    await page.goto(path);
    await expectAccessible(page, path);
  }
  const admin = await adminSession(browser);
  const adminPage = await admin.newPage();
  for (const path of ["/admin", "/admin/products", "/admin/settings", "/admin/reports"]) {
    await adminPage.goto(path);
    await expectAccessible(adminPage, path);
  }
  await admin.close();
});

test("keyboard: the first Tab reaches the skip link, which moves focus to the content", async ({ page, isMobile }) => {
  test.skip(isMobile, "no physical keyboard");
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "ข้ามไปที่เนื้อหา" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator("main#main")).toBeFocused();
});

test("pages carry security headers and robots/sitemap are served", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).toContain("object-src 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["x-powered-by"]).toBeUndefined();
  expect((await request.get("/api/health")).headers()["x-content-type-options"]).toBe("nosniff");

  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /checkout");
  expect(robots).toContain("Sitemap:");
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBeTruthy();
  const xml = await sitemap.text();
  expect(xml).toContain("/p/");
  expect(xml).toContain('hreflang="en"');
});
