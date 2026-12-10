"use client";

import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { SEARCH_SORTS, type SearchResponse } from "@repo/contracts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useRouter } from "@/i18n/navigation";
import { type ListingParams, listingHref } from "@/lib/catalog";
import { FilterPanel } from "./filter-panel";

export function SortSelect({ base, params, defaultSort }: { base: string; params: ListingParams; defaultSort: string }) {
  const t = useTranslations("Listing");
  const router = useRouter();
  const [, startTransition] = useTransition();
  const sorts = params.q ? SEARCH_SORTS : SEARCH_SORTS.filter((s) => s !== "relevance");
  const value = params.sort && (sorts as readonly string[]).includes(params.sort) ? params.sort : defaultSort;
  return (
    <div className="flex items-center gap-2 text-sm">
      <span aria-hidden className="text-muted-foreground">{t("sortBy")}</span>
      <Select
        value={value}
        items={sorts.map((s) => ({ value: s, label: t(`sort.${s}`) }))}
        onValueChange={(v) => startTransition(() => router.push(listingHref(base, params, { sort: v as string }), { scroll: false }))}
      >
        <SelectTrigger data-testid="sort" aria-label={t("sortBy")} className="h-8 min-w-40 bg-surface">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {sorts.map((s) => (
            <SelectItem key={s} value={s}>
              {t(`sort.${s}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function MobileFilters(props: { base: string; params: ListingParams; facets: SearchResponse["facets"]; showCategories: boolean; total: number }) {
  const t = useTranslations("Listing");
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className="flex h-8 items-center gap-1.5 rounded-md border bg-surface px-3 text-sm lg:hidden">
        <SlidersHorizontal className="size-4" aria-hidden />
        {t("filters")}
      </SheetTrigger>
      <SheetContent side="left" className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{t("filters")}</SheetTitle>
        </SheetHeader>
        <div className="px-4 pb-6">
          <FilterPanel {...props} onNavigate={() => setOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
