import { brand } from "@repo/config/brand";
import { formatMoney } from "@repo/contracts";
import type { EmailJob } from "@repo/queue";
import { escapeHtml as e } from "../auth/emails";

type Locale = "th" | "en";
export type OrderMail = {
  kind: "confirmed" | "refunded";
  to: string;
  name: string;
  locale: Locale;
  number: string;
  total: number;
  /** Store coupons taken off (0 when none). */
  coupon?: number;
  url: string;
  items: { title: string; quantity: number; lineTotal: number }[];
};

const COPY = {
  confirmed: {
    th: { subject: (n: string) => `ยืนยันคำสั่งซื้อ ${n}`, heading: "ขอบคุณสำหรับคำสั่งซื้อ", body: "เราได้รับการชำระเงินแล้ว ร้านค้าจะเตรียมจัดส่งสินค้าให้เร็วที่สุด", button: "ดูคำสั่งซื้อ" },
    en: { subject: (n: string) => `Order ${n} confirmed`, heading: "Thanks for your order", body: "We have received your payment. The stores will prepare your items for delivery.", button: "View order" },
  },
  refunded: {
    th: {
      subject: (n: string) => `คืนเงินคำสั่งซื้อ ${n}`,
      heading: "เราคืนเงินให้คุณแล้ว",
      body: "ขออภัย สินค้าบางรายการหมดระหว่างที่การชำระเงินเกินเวลา คำสั่งซื้อนี้จึงถูกยกเลิกและคืนเงินเต็มจำนวน",
      button: "ดูรายละเอียด",
    },
    en: {
      subject: (n: string) => `Refund for order ${n}`,
      heading: "We have refunded you",
      body: "Sorry, some items sold out after the payment time limit passed, so the order was cancelled and refunded in full.",
      button: "View details",
    },
  },
} as const;

const LABELS = {
  th: { greeting: (n: string) => `สวัสดีคุณ ${n}`, number: "เลขที่คำสั่งซื้อ", total: "ยอดรวม", coupon: "คูปองร้าน", note: "อีเมลนี้มาจากระบบจำลอง ไม่มีการตัดเงินจริง" },
  en: { greeting: (n: string) => `Hi ${n},`, number: "Order number", total: "Total", coupon: "Store coupons", note: "This email comes from a demo system; no real money was charged." },
};

/** Order confirmation / refund email (rendered in the API like auth emails; sent by the worker). */
export function renderOrderEmail(mail: OrderMail): EmailJob {
  const copy = COPY[mail.kind][mail.locale];
  const l = LABELS[mail.locale];
  const fmt = (amount: number) => formatMoney(amount, "THB", mail.locale === "th" ? "th-TH" : "en-US");
  const rows = mail.items
    .map((i) => `<tr><td style="padding:4px 0">${e(i.title)} × ${i.quantity}</td><td align="right" style="padding:4px 0">${e(fmt(i.lineTotal))}</td></tr>`)
    .join("");
  const couponRow = mail.coupon
    ? `<tr><td style="padding:4px 0">${e(l.coupon)}</td><td align="right" style="padding:4px 0">-${e(fmt(mail.coupon))}</td></tr>`
    : "";
  const html = `<!doctype html><html lang="${mail.locale}"><body style="margin:0;background:#eaeded;font-family:'IBM Plex Sans Thai','Noto Sans Thai',Arial,sans-serif;color:#0f1111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #d5d9d9;border-radius:8px">
<tr><td style="background:#131921;padding:16px 24px;color:#fff;font-size:20px;font-weight:700">${e(brand.logo.primary)}<span style="color:#ffd814">${e(brand.logo.accent)}</span></td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 16px;font-size:20px">${e(copy.heading)}</h1>
<p style="margin:0 0 12px">${e(l.greeting(mail.name))}</p>
<p style="margin:0 0 16px;line-height:1.6">${e(copy.body)}</p>
<p style="margin:0 0 8px"><strong>${e(l.number)}:</strong> ${e(mail.number)}</p>
<table role="presentation" width="100%" style="border-top:1px solid #d5d9d9;margin:8px 0">${rows}${couponRow}
<tr><td style="padding:8px 0;font-weight:700">${e(l.total)}</td><td align="right" style="padding:8px 0;font-weight:700">${e(fmt(mail.total))}</td></tr></table>
<p style="margin:16px 0"><a href="${e(mail.url)}" style="display:inline-block;background:#ffd814;color:#0f1111;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">${e(copy.button)}</a></p>
<p style="margin:0;font-size:12px;color:#565959">${e(l.note)}</p>
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #d5d9d9;font-size:12px;color:#565959">${e(`${brand.company.legalName} · ${brand.company.address}`)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    l.greeting(mail.name),
    "",
    copy.body,
    "",
    `${l.number}: ${mail.number}`,
    ...mail.items.map((i) => `- ${i.title} × ${i.quantity}: ${fmt(i.lineTotal)}`),
    ...(mail.coupon ? [`${l.coupon}: -${fmt(mail.coupon)}`] : []),
    `${l.total}: ${fmt(mail.total)}`,
    "",
    `${copy.button}: ${mail.url}`,
    "",
    l.note,
  ].join("\n");
  return { to: mail.to, subject: copy.subject(mail.number), html, text };
}
