"use client";

import { Bell } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { UnreadCount } from "@repo/contracts";
import { Link, usePathname } from "@/i18n/navigation";
import { apiSend } from "@/lib/client-api";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/seller", key: "navOverview" },
  // Second, so the bell stays in view in the scrolling mobile nav
  { href: "/seller/notifications", key: "navNotifications" },
  { href: "/seller/orders", key: "navOrders" },
  { href: "/seller/returns", key: "navReturns" },
  { href: "/seller/products", key: "navProducts" },
  { href: "/seller/coupons", key: "navCoupons" },
  { href: "/seller/reviews", key: "navReviews" },
  { href: "/seller/finance", key: "navFinance" },
  { href: "/seller/imports", key: "navImports" },
  { href: "/seller/store", key: "navStore" },
] as const;

/** Unread notices, re-read on every page change (the bell). */
function useUnread(pathname: string) {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let live = true;
    apiSend<UnreadCount>("GET", "/api/notifications/unread-count").then((r) => live && r.data && setUnread(r.data.unread));
    const onRead = (e: Event) => setUnread((e as CustomEvent<number>).detail);
    window.addEventListener("notifications:unread", onRead);
    return () => {
      live = false;
      window.removeEventListener("notifications:unread", onRead);
    };
  }, [pathname]);
  return unread;
}

export function SellerNav() {
  const t = useTranslations("Seller");
  const pathname = usePathname();
  const unread = useUnread(pathname);
  return (
    <nav aria-label={t("nav")}>
      <ul className="flex gap-1 overflow-x-auto md:flex-col">
        {ITEMS.map(({ href, key }) => {
          const active = pathname === href || (href !== "/seller" && pathname.startsWith(href + "/"));
          const bell = key === "navNotifications";
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-md px-3 py-2 text-sm whitespace-nowrap hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
                  active && "bg-surface font-semibold shadow-sm",
                )}
              >
                {bell && <Bell className="size-4" aria-hidden />}
                {t(key)}
                {bell && unread > 0 && (
                  <span className="rounded-full bg-deal px-1.5 text-xs font-semibold text-white" data-testid="unread-badge">
                    <span aria-hidden>{unread > 99 ? "99+" : unread}</span>
                    <span className="sr-only">{t("unreadCount", { count: unread })}</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
