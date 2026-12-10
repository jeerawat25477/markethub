import { describe, expect, test } from "bun:test";
import { escapeHtml, renderAuthEmail } from "./emails";

const base = { to: "a@example.test", name: "Somchai", url: "http://localhost:3000/api/auth/verify-email?token=abc&callbackURL=%2Faccount" };

describe("renderAuthEmail", () => {
  test("Thai verification email carries the link in both bodies", () => {
    const mail = renderAuthEmail({ ...base, kind: "verify-email", locale: "th" });
    expect(mail.subject).toContain("ยืนยันอีเมล");
    expect(mail.text).toContain(base.url);
    expect(mail.html).toContain('lang="th"');
    expect(mail.html).toContain(escapeHtml(base.url)); // & is escaped inside the href
    expect(mail.html).toContain("60 นาที");
  });

  test("English reset email", () => {
    const mail = renderAuthEmail({ ...base, kind: "reset-password", locale: "en" });
    expect(mail.subject).toBe("Reset your MarketHub password");
    expect(mail.text).toContain("Hi Somchai,");
  });

  test("escapes user-controlled values", () => {
    const mail = renderAuthEmail({ ...base, name: '<img src=x onerror="alert(1)">', kind: "verify-email", locale: "en" });
    expect(mail.html).not.toContain("<img");
    expect(mail.html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  });
});
