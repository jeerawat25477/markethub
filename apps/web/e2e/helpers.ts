import { resolve } from "node:path";
import { test as base, expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import postgres from "postgres";

/** Mailpit of the stack under test (E2E_MAILPIT for another stack, e.g. the local production one). */
export const MAILPIT = process.env.E2E_MAILPIT ?? "http://localhost:8025";
export const PASSWORD = "E2E-test-password-1";
export const uniqueEmail = (tag: string) => `e2e-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;

/**
 * Every test gets its own client IP (x-forwarded-for, read by Better Auth behind the
 * trusted Next proxy), so its per-IP sign-in limits don't trip over other tests.
 */
export const test = base.extend<{ clientIp: string }>({
  clientIp: async ({}, provide) => {
    await provide(randomIp());
  },
  context: async ({ context, clientIp }, provide) => {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": clientIp });
    await provide(context);
  },
});
export { expect };

type MailpitMessage = { ID: string; Subject: string };

/** Waits for the newest email to `to` whose text contains a link matching `pattern`. */
export async function linkFromMail(request: APIRequestContext, to: string, pattern: RegExp): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const search = await request.get(`${MAILPIT}/api/v1/search`, { params: { query: `to:"${to}"` } });
        const { messages } = (await search.json()) as { messages: MailpitMessage[] };
        for (const m of messages) {
          const full = await (await request.get(`${MAILPIT}/api/v1/message/${m.ID}`)).json();
          link = (full.Text as string).match(pattern)?.[0];
          if (link) return true;
        }
        return false;
      },
      { timeout: 20_000, message: `no email with ${pattern} reached Mailpit for ${to}` },
    )
    .toBe(true);
  return link!;
}

export const VERIFY_LINK = /https?:\/\/\S+\/api\/auth\/verify-email\?\S+/;
export const RESET_LINK = /https?:\/\/\S+\/api\/auth\/reset-password\/\S+/;

/** Signs up through the API, opens the emailed link, and leaves the context signed in. */
export async function createVerifiedUser(context: BrowserContext, tag: string, name = "E2E Tester") {
  const email = uniqueEmail(tag);
  // A browser sends Origin; Better Auth checks it once the context holds a cookie (e.g. a guest cart)
  const origin = new URL(test.info().project.use.baseURL!).origin;
  const res = await context.request.post("/api/auth/sign-up/email", { data: { email, password: PASSWORD, name }, headers: { origin } });
  expect(res.ok()).toBeTruthy();
  const link = await linkFromMail(context.request, email, VERIFY_LINK);
  const url = new URL(link);
  // Same path on whichever server the test targets (dev, production build, Docker)
  const verified = await context.request.get(url.pathname + url.search);
  expect(verified.ok()).toBeTruthy();
  return { email, name };
}

/**
 * A fake client IP from 100.64.0.0/10 (carrier-grade NAT): outside every trusted-proxy list.
 * Not 10.x: production trusts 10.0.0.0/8 (Coolify's network), so 10.x clients would look
 * like proxies and all tests would share one rate-limit bucket.
 */
const randomIp = () => {
  const n = () => Math.floor(Math.random() * 254) + 1;
  return `100.${64 + Math.floor(Math.random() * 64)}.${n()}.${n()}`;
};

/** A second, separate browser session (own cookies and client IP) for setting up a user. */
export async function otherSession(browser: Browser) {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    extraHTTPHeaders: { "x-forwarded-for": randomIp() },
  });
  return context;
}

/** Direct database access for set-up only (e.g. making an admin), like the teardown. */
export async function withDb<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  if (!process.env.E2E_DATABASE_URL && !process.env.DATABASE_URL) process.loadEnvFile(resolve(process.cwd(), "../../.env"));
  const sql = postgres((process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL)!, { max: 1, onnotice: () => {} });
  try {
    return await run(sql);
  } finally {
    await sql.end();
  }
}

export const setRole = (email: string, role: "customer" | "seller" | "admin") =>
  withDb((sql) => sql`update "user" set role = ${role} where email = ${email}`);

/** A signed-in admin in its own browser context. */
export async function adminSession(browser: Browser) {
  const context = await otherSession(browser);
  const { email } = await createVerifiedUser(context, "admin");
  await setRole(email, "admin");
  return context;
}

/**
 * On a seller product page: submit for review, have an admin approve it (Phase 7A), and wait
 * until the page shows it on sale.
 */
export async function submitAndApprove(page: Page, browser: Browser) {
  await page.getByTestId("publish").click();
  await expect(page.getByTestId("product-status")).toContainText("รอตรวจ");
  const id = new URL(page.url()).pathname.split("/").pop()!;
  const admin = await adminSession(browser);
  const res = await admin.request.post(`/api/admin/products/${id}/approve`);
  expect(res.ok(), await res.text()).toBeTruthy();
  await admin.close();
  await page.reload();
  await expect(page.getByTestId("product-status")).toContainText("วางขาย");
}
