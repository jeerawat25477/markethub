"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/seller", key: "navOverview" },
  { href: "/seller/products", key: "navProducts" },
  { href: "/seller/imports", key: "navImports" },
  { href: "/seller/store", key: "navStore" },
] as const;

export function SellerNav() {
  const t = useTranslations("Seller");
  const pathname = usePathname();
  return (
    <nav aria-label={t("nav")}>
      <ul className="flex gap-1 overflow-x-auto md:flex-col">
        {ITEMS.map(({ href, key }) => {
          const active = pathname === href || (href !== "/seller" && pathname.startsWith(href + "/"));
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block rounded-md px-3 py-2 text-sm whitespace-nowrap hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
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
