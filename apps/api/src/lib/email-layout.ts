import { brand } from "@repo/config/brand";
import type { EmailJob } from "@repo/queue";
import { escapeHtml as e } from "../modules/auth/emails";

export type Locale = "th" | "en";

/** A short notice email: heading, paragraphs and one button (store approval, …). */
export function renderNoticeEmail(mail: {
  to: string;
  locale: Locale;
  subject: string;
  greeting: string;
  heading: string;
  paragraphs: string[];
  button: { label: string; url: string };
}): EmailJob {
  const body = mail.paragraphs.map((p) => `<p style="margin:0 0 12px;line-height:1.6">${e(p)}</p>`).join("");
  const html = `<!doctype html><html lang="${mail.locale}"><body style="margin:0;background:#eaeded;font-family:'IBM Plex Sans Thai','Noto Sans Thai',Arial,sans-serif;color:#0f1111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #d5d9d9;border-radius:8px">
<tr><td style="background:#131921;padding:16px 24px;color:#fff;font-size:20px;font-weight:700">${e(brand.logo.primary)}<span style="color:#ffd814">${e(brand.logo.accent)}</span></td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 16px;font-size:20px">${e(mail.heading)}</h1>
<p style="margin:0 0 12px">${e(mail.greeting)}</p>
${body}
<p style="margin:16px 0"><a href="${e(mail.button.url)}" style="display:inline-block;background:#ffd814;color:#0f1111;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">${e(mail.button.label)}</a></p>
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #d5d9d9;font-size:12px;color:#565959">${e(`${brand.company.legalName} · ${brand.company.address}`)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [mail.greeting, "", ...mail.paragraphs, "", `${mail.button.label}: ${mail.button.url}`].join("\n");
  return { to: mail.to, subject: mail.subject, html, text };
}
