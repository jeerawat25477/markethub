import { createVerifiedUser, expect, MAILPIT, PASSWORD, test, uniqueEmail } from "./helpers";

/** Phase 0 (internship step 2.3): every service is wired up and works for real. */


test("the site is Thai by default and every system check is healthy", async ({ page }) => {
  await page.goto("/status");
  await expect(page.locator("html")).toHaveAttribute("lang", "th");
  for (const name of ["database", "redis", "storage", "worker"]) {
    // The page streams in: a hidden copy may exist for a moment (techContext: Suspense)
    await expect(page.locator(`[data-check="${name}"]`).first()).toHaveAttribute("data-ok", "true");
  }
});

test("language switcher moves between Thai and English", async ({ page }) => {
  await page.goto("/status");
  await page.getByRole("navigation", { name: "ภาษา" }).getByRole("link", { name: "EN" }).click();
  await expect(page).toHaveURL(/\/en\/status$/);
  await expect(page.getByRole("heading", { name: "System status" })).toBeVisible();
  await page.getByRole("navigation", { name: "Language" }).getByRole("link", { name: "ไทย" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "th");
});

test("sign-up and the session cookie work through the same-origin /api rewrite", async ({ page }) => {
  const email = uniqueEmail("auth");
  const signUp = await page.request.post("/api/auth/sign-up/email", { data: { email, password: PASSWORD, name: "E2E Tester" } });
  expect(signUp.ok()).toBeTruthy();
  // No session until the email is verified (Phase 2)
  expect(await (await page.request.get("/api/auth/get-session")).json()).toBeNull();

  const { email: verified } = await createVerifiedUser(page.context(), "auth-session");
  const session = await (await page.request.get("/api/auth/get-session")).json();
  expect(session.user.email).toBe(verified);
});

test("a signed-in browser uploads a file straight to object storage", async ({ page }) => {
  await createVerifiedUser(page.context(), "upload", "E2E Uploader");
  await page.goto("/");

  // Runs inside the page, so storage CORS for the site origin is exercised too
  const result = await page.evaluate(async () => {
    const bytes = new TextEncoder().encode("e2e-upload");
    const presign = await fetch("/api/uploads/presign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: "e2e.png", contentType: "image/png", size: bytes.byteLength }),
    });
    const { url, key } = await presign.json();
    const put = await fetch(url, { method: "PUT", headers: { "Content-Type": "image/png" }, body: bytes });
    return { presign: presign.status, put: put.status, key: key as string };
  });

  expect(result.presign).toBe(200);
  expect(result.put).toBe(200);
  expect(result.key).toMatch(/^uploads\/[^/]+\/\d{4}\/\d{2}\/[0-9a-f-]{36}-e2e\.png$/);
});

test("uploads require a session", async ({ request }) => {
  const res = await request.post("/api/uploads/presign", {
    data: { filename: "x.png", contentType: "image/png", size: 1 },
  });
  expect(res.status()).toBe(401);
});

test("email travels API → outbox → BullMQ → worker → SMTP", async ({ request }) => {
  const to = uniqueEmail("mail");
  const res = await request.post("/api/dev/test-email", { data: { to } });
  expect(res.ok()).toBeTruthy();

  await expect
    .poll(
      async () => {
        const search = await request.get(`${MAILPIT}/api/v1/search`, { params: { query: `to:"${to}"` } });
        return (await search.json()).messages_count as number;
      },
      { timeout: 20_000, message: "email never reached Mailpit" },
    )
    .toBe(1);
});
