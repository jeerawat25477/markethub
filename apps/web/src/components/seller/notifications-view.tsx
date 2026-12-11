"use client";

import { AlertTriangle, ShoppingBag, Undo2, CheckCircle2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { NotificationDto, NotificationList, UnreadCount } from "@repo/contracts";
import { Panel, smallButton } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { money } from "@/lib/catalog";
import { apiSend } from "@/lib/client-api";
import { formatDateTime } from "@/lib/orders";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";

/** Tells the nav's bell the new unread count. */
const announce = (unread: number) => window.dispatchEvent(new CustomEvent("notifications:unread", { detail: unread }));

export function NotificationsView({ data }: { data: NotificationList }) {
  const t = useTranslations("Notifications");
  const locale = useLocale();
  const hydrated = useHydrated();
  const [items, setItems] = useState(data.items);
  const unread = items.filter((n) => !n.read).length;

  async function markRead(body: { ids: string[] } | { all: true }) {
    const res = await apiSend<UnreadCount>("POST", "/api/notifications/read", body);
    if (!res.data) return;
    setItems((list) => list.map((n) => ("all" in body || body.ids.includes(n.id) ? { ...n, read: true } : n)));
    announce(res.data.unread);
  }

  const text = (n: NotificationDto) =>
    n.type === "order.new"
      ? t("orderNew", { number: String(n.data.orderNumber), total: money({ amount: Number(n.data.total), currency: "THB" }, locale) })
      : n.type === "stock.low"
        ? t("stockLow", { title: String(n.data.title), sku: String(n.data.sku), count: Number(n.data.available) })
        : n.type === "order.cancelled"
          ? t("orderCancelled", { number: String(n.data.orderNumber) })
          : n.type === "return.requested"
            ? t("returnRequested", { number: String(n.data.orderNumber) })
            : n.type === "return.shipped_back"
              ? t("returnShippedBack", { number: String(n.data.orderNumber) })
              : n.type === "product.approved"
                ? t("productApproved", { title: String(n.data.title) })
                : n.type === "product.rejected"
                  ? t("productRejected", { title: String(n.data.title), reason: String(n.data.reason ?? "") })
                  : n.type === "store.suspended"
                    ? t("storeSuspended", { reason: String(n.data.reason ?? "") })
                    : n.type === "store.reinstated"
                      ? t("storeReinstated")
                      : n.type === "coupon.disabled"
                        ? t("couponDisabled", { code: String(n.data.code), reason: String(n.data.reason ?? "") })
                        : n.type === "flash_deal.scheduled"
                          ? t("flashDealScheduled", { title: String(n.data.title), sku: String(n.data.sku), price: money({ amount: Number(n.data.dealAmount), currency: "THB" }, locale), startsAt: formatDateTime(String(n.data.startsAt), locale) })
                          : t("payoutRecorded", { amount: money({ amount: Number(n.data.amount), currency: "THB" }, locale), reference: String(n.data.reference) });

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        {unread > 0 && (
          <button type="button" className={smallButton} disabled={!hydrated} onClick={() => markRead({ all: true })} data-testid="mark-all-read">
            {t("markAll")}
          </button>
        )}
      </header>
      <Panel>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="divide-y" data-testid="notifications">
            {items.map((n) => {
              const Icon = n.type === "order.new" ? ShoppingBag : n.type === "stock.low" || n.type === "product.rejected" || n.type === "store.suspended" || n.type === "coupon.disabled" ? AlertTriangle : n.type.startsWith("return.") || n.type === "order.cancelled" ? Undo2 : CheckCircle2;
              return (
                <li key={n.id} className={cn("flex items-start gap-3 py-3 text-sm", !n.read && "font-medium")} data-testid="notification" data-type={n.type}>
                  <Icon className={cn("mt-0.5 size-4 shrink-0", n.type === "stock.low" || n.type === "product.rejected" || n.type === "store.suspended" || n.type === "coupon.disabled" ? "text-deal" : "text-success")} aria-hidden />
                  <div className="min-w-0 flex-1">
                    {n.link ? (
                      <Link href={n.link} className="hover:underline" onClick={() => !n.read && markRead({ ids: [n.id] })}>
                        {text(n)}
                      </Link>
                    ) : (
                      <p>{text(n)}</p>
                    )}
                    <p className="text-xs font-normal text-muted-foreground">
                      {formatDateTime(n.createdAt, locale)}
                      {!n.read && <span className="ml-2 rounded-full bg-deal/10 px-1.5 text-deal">{t("new")}</span>}
                    </p>
                  </div>
                  {!n.read && (
                    <button type="button" className={smallButton} disabled={!hydrated} onClick={() => markRead({ ids: [n.id] })}>
                      {t("markRead")}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {data.pageCount > 1 && (
          <nav aria-label={t("pages")} className="mt-4 flex justify-between text-sm">
            {data.page > 1 ? <Link href={{ pathname: "/seller/notifications", query: { page: data.page - 1 } }}>← {t("prev")}</Link> : <span />}
            {data.page < data.pageCount ? <Link href={{ pathname: "/seller/notifications", query: { page: data.page + 1 } }}>{t("next")} →</Link> : <span />}
          </nav>
        )}
      </Panel>
    </div>
  );
}
