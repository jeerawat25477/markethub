"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/account", key: "overview" },
  { href: "/account/orders", key: "ordersCard" },
  { href: "/account/returns", key: "returnsCard" },
  { href: "/account/reviews", key: "reviewsCard" },
  { href: "/account/profile", key: "profileCard" },
  { href: "/account/addresses", key: "addressesCard" },
  { href: "/account/wishlist", key: "wishlistCard" },
] as const;

export function AccountNav({ label }: { label: string }) {
  const t = useTranslations("Account");
  const pathname = usePathname();
  return (
    <nav aria-label={label}>
      <ul className="flex gap-1 overflow-x-auto md:flex-col">
        {ITEMS.map(({ href, key }) => {
          const active = pathname === href || (href !== "/account" && pathname.startsWith(href + "/"));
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
