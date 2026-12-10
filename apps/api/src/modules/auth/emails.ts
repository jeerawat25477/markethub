import { brand } from "@repo/config/brand";
import { LINK_TTL_SECONDS, type AuthMail, type Locale } from "@repo/auth";
import type { EmailJob } from "@repo/queue";

/** Email colours mirror the web tokens (header and CTA) in apps/web/src/app/globals.css. */
const COLORS = { header: "#131921", cta: "#ffd814", ctaText: "#0f1111", muted: "#565959", border: "#d5d9d9" };

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (ch) => ESCAPES[ch]!);

type Copy = { subject: string; heading: string; body: string; button: string; ignore: string };

const minutes = LINK_TTL_SECONDS / 60;

const COPY: Record<AuthMail["kind"], Record<Locale, Copy>> = {
  "verify-email": {
    th: {
      subject: `ยืนยันอีเมลของคุณสำหรับ ${brand.name}`,
      heading: "ยืนยันอีเมลของคุณ",
      body: `กดปุ่มด้านล่างเพื่อยืนยันอีเมลและเริ่มใช้งานบัญชี ลิงก์นี้ใช้ได้ ${minutes} นาที`,
      button: "ยืนยันอีเมล",
      ignore: "ถ้าคุณไม่ได้สมัครสมาชิก ไม่ต้องทำอะไร บัญชีจะไม่ถูกเปิดใช้งาน",
    },
    en: {
      subject: `Verify your email for ${brand.name}`,
      heading: "Verify your email",
      body: `Press the button below to verify your email and start using your account. The link works for ${minutes} minutes.`,
      button: "Verify email",
      ignore: "If you didn't sign up, you can ignore this email and the account stays inactive.",
    },
  },
  "reset-password": {
    th: {
      subject: `ตั้งรหัสผ่านใหม่สำหรับ ${brand.name}`,
      heading: "ตั้งรหัสผ่านใหม่",
      body: `มีคำขอตั้งรหัสผ่านใหม่สำหรับบัญชีนี้ กดปุ่มด้านล่างภายใน ${minutes} นาที หลังเปลี่ยนแล้วทุกอุปกรณ์จะออกจากระบบ`,
      button: "ตั้งรหัสผ่านใหม่",
      ignore: "ถ้าคุณไม่ได้ขอ ไม่ต้องทำอะไร รหัสผ่านเดิมยังใช้ได้ตามปกติ",
    },
    en: {
      subject: `Reset your ${brand.name} password`,
      heading: "Reset your password",
      body: `Someone asked to reset the password for this account. Press the button below within ${minutes} minutes. Every device will be signed out after the change.`,
      button: "Reset password",
      ignore: "If you didn't ask for this, you can ignore this email and your password stays the same.",
    },
  },
};

const GREETING: Record<Locale, (name: string) => string> = {
  th: (name) => `สวัสดีคุณ ${name}`,
  en: (name) => `Hi ${name},`,
};

/** Builds the subject, HTML and plain-text bodies for an auth email. Pure; values are escaped. */
export function renderAuthEmail(mail: AuthMail): EmailJob {
  const copy = COPY[mail.kind][mail.locale];
  const greeting = GREETING[mail.locale](mail.name);
  const footer = `${brand.company.legalName} · ${brand.company.address}`;
  const e = escapeHtml;

  const html = `<!doctype html><html lang="${mail.locale}"><body style="margin:0;background:#eaeded;font-family:'IBM Plex Sans Thai','Noto Sans Thai',Arial,sans-serif;color:${COLORS.ctaText}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid ${COLORS.border};border-radius:8px;overflow:hidden">
<tr><td style="background:${COLORS.header};padding:16px 24px;color:#fff;font-size:20px;font-weight:700">${e(brand.logo.primary)}<span style="color:${COLORS.cta}">${e(brand.logo.accent)}</span></td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 16px;font-size:20px">${e(copy.heading)}</h1>
<p style="margin:0 0 12px">${e(greeting)}</p>
<p style="margin:0 0 20px;line-height:1.6">${e(copy.body)}</p>
<p style="margin:0 0 20px"><a href="${e(mail.url)}" style="display:inline-block;background:${COLORS.cta};color:${COLORS.ctaText};padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">${e(copy.button)}</a></p>
<p style="margin:0 0 8px;font-size:13px;color:${COLORS.muted};word-break:break-all">${e(mail.url)}</p>
<p style="margin:16px 0 0;font-size:13px;color:${COLORS.muted}">${e(copy.ignore)}</p>
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid ${COLORS.border};font-size:12px;color:${COLORS.muted}">${e(footer)}</td></tr>
</table></td></tr></table></body></html>`;

  const text = [greeting, "", copy.body, "", `${copy.button}: ${mail.url}`, "", copy.ignore, "", "—", footer].join("\n");
  return { to: mail.to, subject: copy.subject, html, text };
}
