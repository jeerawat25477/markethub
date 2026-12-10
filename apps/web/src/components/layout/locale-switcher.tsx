"use client";

import { useLocale } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { cn } from "@/lib/utils";

const LABELS = { th: "ไทย", en: "EN" } as const;

export function LocaleSwitcher({ label }: { label: string }) {
  const pathname = usePathname();
  const current = useLocale();
  // Keep the query (search terms, filters, chosen variant) when switching language
  const query = Object.fromEntries(useSearchParams());
  return (
    <nav aria-label={label} className="flex items-center gap-1 text-sm">
      {routing.locales.map((locale) => (
        <Link
          key={locale}
          href={{ pathname, query }}
          locale={locale}
          hrefLang={locale}
          aria-current={locale === current ? "true" : undefined}
          className={cn(
            "rounded-sm px-2 py-1 focus-visible:outline-2 focus-visible:outline-cta",
            locale === current ? "font-semibold text-cta" : "text-header-foreground/80 hover:text-header-foreground",
          )}
        >
          {LABELS[locale]}
        </Link>
      ))}
    </nav>
  );
}
