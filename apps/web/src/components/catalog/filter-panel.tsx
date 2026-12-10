"use client";

import { Star } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import type { SearchResponse } from "@repo/contracts";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Link, useRouter } from "@/i18n/navigation";
import { type ListingParams, listingHref, pickName } from "@/lib/catalog";
import { cn } from "@/lib/utils";

type Props = {
  base: string;
  params: ListingParams;
  facets: SearchResponse["facets"];
  /** Category facet links only make sense on the search page. */
  showCategories: boolean;
  onNavigate?: () => void;
};

const toggle = (list: string | undefined, slug: string) => {
  const set = new Set((list ?? "").split(",").filter(Boolean));
  if (set.has(slug)) set.delete(slug);
  else set.add(slug);
  return [...set].join(",") || null;
};

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="border-b py-4 last:border-b-0">
      <legend className="mb-2 text-sm font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

export function FilterPanel({ base, params, facets, showCategories, onNavigate }: Props) {
  const t = useTranslations("Listing");
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [min, setMin] = useState(params.min ?? "");
  const [max, setMax] = useState(params.max ?? "");

  const navigate = (changes: Partial<Record<keyof ListingParams, string | null>>) => {
    onNavigate?.();
    startTransition(() => router.push(listingHref(base, params, changes), { scroll: false }));
  };

  const selected = (list: string | undefined) => new Set((list ?? "").split(",").filter(Boolean));
  const brands = selected(params.brand);
  const stores = selected(params.store);
  const hasFilters = Boolean(params.brand || params.store || params.min || params.max || params.rating || params.stock || params.category);

  return (
    <div data-testid="filters" aria-busy={pending} className={cn("transition-opacity", pending && "opacity-60")}>
      {hasFilters && (
        <button type="button" onClick={() => navigate({ brand: null, store: null, min: null, max: null, rating: null, stock: null, category: null })} className="mb-2 text-sm font-medium underline underline-offset-4">
          {t("clearAll")}
        </button>
      )}

      {showCategories && facets.categories.length > 0 && (
        <Group title={t("category")}>
          <ul className="space-y-1 text-sm">
            {facets.categories.map((c) => (
              <li key={c.slug}>
                <Link
                  href={listingHref(base, params, { category: params.category === c.slug ? null : c.slug })}
                  onClick={onNavigate}
                  aria-current={params.category === c.slug ? "true" : undefined}
                  className="flex justify-between gap-2 rounded-sm hover:underline aria-[current]:font-semibold"
                >
                  {pickName(c.name, locale)} <span className="text-muted-foreground">{c.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Group>
      )}

      <Group title={t("price")}>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            navigate({ min: min.trim() || null, max: max.trim() || null });
          }}
        >
          <label className="flex-1 text-xs text-muted-foreground">
            {t("priceMin")}
            <Input name="min" inputMode="numeric" pattern="[0-9]*" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))} placeholder={String(Math.floor(facets.price.min / 100))} className="mt-1 h-8" />
          </label>
          <label className="flex-1 text-xs text-muted-foreground">
            {t("priceMax")}
            <Input name="max" inputMode="numeric" pattern="[0-9]*" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))} placeholder={String(Math.ceil(facets.price.max / 100))} className="mt-1 h-8" />
          </label>
          <button type="submit" className="h-8 rounded-md border px-3 text-sm hover:bg-muted">
            {t("apply")}
          </button>
        </form>
      </Group>

      {[
        { key: "brand" as const, title: t("brand"), items: facets.brands, chosen: brands },
        { key: "store" as const, title: t("store"), items: facets.stores, chosen: stores },
      ].map((g) =>
        g.items.length || g.chosen.size ? (
          <Group key={g.key} title={g.title}>
            <ul className="space-y-1.5 text-sm">
              {g.items.map((item) => (
                <li key={item.slug}>
                  <label className="relative flex cursor-pointer items-center gap-2">
                    <Checkbox aria-label={pickName(item.name, locale)} checked={g.chosen.has(item.slug)} onCheckedChange={() => navigate({ [g.key]: toggle(params[g.key], item.slug) })} />
                    <span className="flex-1">{pickName(item.name, locale)}</span>
                    <span className="text-muted-foreground">{item.count}</span>
                  </label>
                </li>
              ))}
            </ul>
          </Group>
        ) : null,
      )}

      <Group title={t("rating")}>
        <ul className="space-y-1 text-sm">
          {[4, 3, 2, 1].map((n) => (
            <li key={n}>
              <Link
                href={listingHref(base, params, { rating: params.rating === String(n) ? null : String(n) })}
                onClick={onNavigate}
                aria-current={params.rating === String(n) ? "true" : undefined}
                className="flex items-center gap-1 rounded-sm hover:underline aria-[current]:font-semibold"
              >
                <span aria-hidden className="flex text-rating">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} className={cn("size-3.5", s <= n ? "fill-current" : "fill-none")} />
                  ))}
                </span>
                {t("ratingUp", { n })}
              </Link>
            </li>
          ))}
        </ul>
      </Group>

      <Group title={t("availability")}>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox aria-label={t("inStockOnly")} checked={params.stock === "1"} onCheckedChange={(v) => navigate({ stock: v ? "1" : null })} />
          {t("inStockOnly")}
        </label>
      </Group>
    </div>
  );
}
