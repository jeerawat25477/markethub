"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/admin", key: "navDashboard" },
  { href: "/admin/products", key: "navProducts" },
  { href: "/admin/stores", key: "navStores" },
  { href: "/admin/seller-applications", key: "navApplications" },
  { href: "/admin/orders", key: "navOrders" },
  { href: "/admin/returns", key: "navReturns" },
  { href: "/admin/payments", key: "navPayments" },
  { href: "/admin/payouts", key: "navPayouts" },
  { href: "/admin/reviews", key: "navReviews" },
  { href: "/admin/inventory", key: "navInventory" },
  { href: "/admin/categories", key: "navCategories" },
  { href: "/admin/brands", key: "navBrands" },
  { href: "/admin/attributes", key: "navAttributes" },
  { href: "/admin/home", key: "navHome" },
  { href: "/admin/banners", key: "navBanners" },
  { href: "/admin/flash-deals", key: "navDeals" },
  { href: "/admin/coupons", key: "navCoupons" },
  { href: "/admin/settings", key: "navSettings" },
  { href: "/admin/reports", key: "navReports" },
  { href: "/admin/users", key: "navUsers" },
  { href: "/admin/roles", key: "navRoles" },
  { href: "/admin/audit", key: "navAudit" },
  { href: "/admin/queues", key: "navQueues" },
] as const;

export function AdminNav() {
  const t = useTranslations("Admin");
  const pathname = usePathname();
  return (
    <nav aria-label={t("nav")}>
      <ul className="flex gap-1 overflow-x-auto md:flex-col">
        {ITEMS.map(({ href, key }) => {
          const active = pathname === href || (href !== "/admin" && pathname.startsWith(href + "/"));
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex rounded-md px-3 py-2 text-sm whitespace-nowrap hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
                  active && "bg-surface font-semibold shadow-sm",
                )}
              >
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
