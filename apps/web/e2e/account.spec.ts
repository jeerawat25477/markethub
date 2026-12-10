import { createVerifiedUser, expect, linkFromMail, otherSession, PASSWORD, RESET_LINK, test, uniqueEmail, VERIFY_LINK } from "./helpers";

/** Phase 2 (internship step 2.4): sign-up, email verification, sign-in and the address book work for real. */

const sameSite = (link: string) => {
  const url = new URL(link);
  return url.pathname + url.search;
};

test("sign up → verify through the emailed link → signed in", async ({ page }) => {
  const email = uniqueEmail("signup");
  await page.goto("/sign-up");
  await page.getByLabel("ชื่อของคุณ").fill("สมหญิง ทดสอบ");
  await page.getByLabel("อีเมล").fill(email);
  await page.getByLabel("รหัสผ่าน", { exact: true }).fill(PASSWORD);
  await page.getByLabel("ยืนยันรหัสผ่าน").fill(PASSWORD);
  await page.getByRole("button", { name: "สร้างบัญชี" }).click();

  await expect(page).toHaveURL(/\/verify-email$/);
  await expect(page.getByTestId("verify-sent")).toContainText(email);
  // Not signed in until the email is verified
  await expect(page.getByTestId("sign-in-link")).toBeVisible();

  await page.goto(sameSite(await linkFromMail(page.request, email, VERIFY_LINK)));
  await expect(page).toHaveURL(/\/verify-email\/done$/);
  await expect(page.getByRole("heading", { name: "ยืนยันอีเมลเรียบร้อย" })).toBeVisible();
  await expect(page.getByTestId("account-menu")).toContainText("สมหญิง ทดสอบ");

  await page.getByRole("link", { name: "ไปที่บัญชีของฉัน" }).click();
  await expect(page.getByRole("heading", { name: "สวัสดีคุณ สมหญิง ทดสอบ" })).toBeVisible();
});

test("account pages send visitors to sign in and back again", async ({ page, browser }) => {
  const res = await page.goto("/account/addresses");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount%2Faddresses$/);
  expect(res?.status()).toBe(200);

  // Wrong password: the Thai error is shown inline
  const setup = await otherSession(browser);
  const { email } = await createVerifiedUser(setup, "next");
  await setup.close();
  await page.getByLabel("อีเมล").fill(email);
  await page.getByLabel("รหัสผ่าน", { exact: true }).fill("wrong-password-1");
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" })).toBeVisible();

  await page.getByLabel("รหัสผ่าน", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await expect(page).toHaveURL(/\/account\/addresses$/);
  await expect(page.getByRole("heading", { name: "สมุดที่อยู่" })).toBeVisible();
});

test("account responses are never stored by shared caches", async ({ page }) => {
  await createVerifiedUser(page.context(), "cache");
  const res = await page.goto("/account");
  const cacheControl = res?.headers()["cache-control"] ?? "";
  expect(cacheControl).toMatch(/no-store|no-cache/);
  expect(cacheControl).not.toMatch(/public|s-maxage/);
});

test("address book: add, add a second as default, delete", async ({ page }) => {
  await createVerifiedUser(page.context(), "address", "ผู้ทดสอบ ที่อยู่");
  await page.goto("/account/addresses");
  await expect(page.getByText("ยังไม่มีที่อยู่")).toBeVisible();

  async function addAddress(name: string, area: string, pick: RegExp, makeDefault = false) {
    await page.getByRole("button", { name: "เพิ่มที่อยู่" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("ชื่อผู้รับ").fill(name);
    await dialog.getByLabel("เบอร์โทรศัพท์").fill("081-234-5678");
    await dialog.getByLabel("บ้านเลขที่ ถนน ซอย").fill("99/1 ถนนทดสอบ");
    await dialog.getByRole("combobox").fill(area);
    await dialog.getByRole("option", { name: pick }).first().click();
    await expect(dialog.getByTestId("area-selected")).toContainText(pick);
    if (makeDefault) await dialog.getByLabel("ใช้เป็นที่อยู่หลัก").check();
    await dialog.getByRole("button", { name: "บันทึก" }).click();
    await expect(dialog).toBeHidden();
  }

  await addAddress("คนที่หนึ่ง", "สีลม", /แขวงสีลม เขตบางรัก กรุงเทพมหานคร 10500/);
  const cards = page.getByTestId("address-card");
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toHaveAttribute("data-default", "true");
  await expect(cards.first()).toContainText("081-234-5678");

  // Search by postal code, then make the new one the default
  await addAddress("คนที่สอง", "50200", /50200/, true);
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText("คนที่สอง");
  await expect(cards.first()).toHaveAttribute("data-default", "true");
  await expect(page.getByTestId("address-count")).toHaveText("2 จาก 10 ที่");

  // Deleting the default hands it to the other address
  await cards.first().getByRole("button", { name: "ลบ" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "ลบที่อยู่" }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("คนที่หนึ่ง");
  await expect(cards.first()).toHaveAttribute("data-default", "true");

  // Still there after a reload: it came from the API, not local state
  await page.reload();
  await expect(cards).toHaveCount(1);
});

test("forgot password → emailed link → new password works, the old one doesn't", async ({ page, browser }) => {
  const setup = await otherSession(browser);
  const { email } = await createVerifiedUser(setup, "reset");
  await setup.close();

  await page.goto("/forgot-password");
  await page.getByLabel("อีเมล").fill(email);
  await page.getByRole("button", { name: "ส่งลิงก์ตั้งรหัสผ่านใหม่" }).click();
  await expect(page.getByTestId("forgot-sent")).toBeVisible();

  await page.goto(sameSite(await linkFromMail(page.request, email, RESET_LINK)));
  await expect(page).toHaveURL(/\/reset-password\?token=/);
  const newPassword = "Another-pass-456";
  await page.getByLabel("รหัสผ่านใหม่").fill(newPassword);
  await page.getByLabel("ยืนยันรหัสผ่าน").fill(newPassword);
  await page.getByRole("button", { name: "บันทึกรหัสผ่านใหม่" }).click();
  await expect(page.getByRole("status")).toContainText("ตั้งรหัสผ่านใหม่แล้ว");

  const old = await page.request.post("/api/auth/sign-in/email", { data: { email, password: PASSWORD } });
  expect(old.status()).toBe(401);
  const fresh = await page.request.post("/api/auth/sign-in/email", { data: { email, password: newPassword } });
  expect(fresh.ok()).toBeTruthy();
});

test("signing out from the account menu", async ({ page }) => {
  await createVerifiedUser(page.context(), "signout", "ออก ระบบ");
  await page.goto("/");
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitem", { name: "ออกจากระบบ" }).click();
  await expect(page.getByTestId("sign-in-link")).toBeVisible();
  expect(await (await page.request.get("/api/auth/get-session")).json()).toBeNull();
});

test("help pages are linked from the footer and unknown topics are 404", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "ลิงก์ช่วยเหลือ" }).getByRole("link", { name: "การจัดส่ง" }).click();
  await expect(page).toHaveURL(/\/help\/shipping$/);
  await expect(page.getByRole("heading", { name: "การจัดส่ง" })).toBeVisible();
  const missing = await page.goto("/help/nope");
  expect(missing?.status()).toBe(404);
});
