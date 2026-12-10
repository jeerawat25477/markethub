"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { ProductCard as ProductCardDto } from "@repo/contracts";
import { ProductCard } from "@/components/catalog/product-card";
import { clearRecentlyViewed, readRecentlyViewed } from "@/lib/recently-viewed";

/** Rendered on the client only: the list lives in this browser's localStorage. */
export function RecentlyViewed() {
  const t = useTranslations("Home");
  const [products, setProducts] = useState<ProductCardDto[]>([]);

  useEffect(() => {
    const ids = readRecentlyViewed();
    if (!ids.length) return;
    const controller = new AbortController();
    fetch(`/api/catalog/products?ids=${ids.join(",")}`, { signal: controller.signal })
      .then((r) => (r.ok ? (r.json() as Promise<ProductCardDto[]>) : []))
      .then(setProducts)
      .catch(() => {});
    return () => controller.abort();
  }, []);

  if (!products.length) return null;
  return (
    <section aria-labelledby="recent-title" data-testid="recently-viewed" className="rounded-lg bg-surface p-4 shadow-card">
      <div className="mb-3 flex items-end justify-between gap-2">
        <div>
          <h2 id="recent-title" className="text-lg font-bold">
            {t("recentlyViewed")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("recentlyViewedNote")}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            clearRecentlyViewed();
            setProducts([]);
          }}
          className="text-sm underline-offset-4 hover:underline"
        >
          {t("clearRecent")}
        </button>
      </div>
      <ul className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
        {products.map((p) => (
          <li key={p.id} className="flex w-40 shrink-0 sm:w-48">
            <ProductCard product={p} className="w-full shadow-none ring-1 ring-border" />
          </li>
        ))}
      </ul>
    </section>
  );
}
