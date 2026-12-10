import type { OrderStatus } from "@repo/contracts";

/** Date and time in Thailand, in the page's language. */
export const formatDateTime = (iso: string, locale: string, withTime = true) =>
  new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "th-TH", {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
    timeZone: "Asia/Bangkok",
  }).format(new Date(iso));

export const formatTime = (iso: string, locale: string) =>
  new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "th-TH", { timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(iso));

/** Badge colours per order status (tokens from globals.css). */
export const STATUS_CLASS: Record<OrderStatus, string> = {
  pending_payment: "bg-cta/20 text-foreground",
  paid: "bg-success/15 text-success",
  processing: "bg-success/15 text-success",
  completed: "bg-muted text-foreground",
  cancelled: "bg-deal/10 text-deal",
};
