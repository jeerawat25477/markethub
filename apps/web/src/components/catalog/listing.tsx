import { SearchX } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { SearchResponse } from "@repo/contracts";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Link } from "@/i18n/navigation";
import { type ListingParams, listingHref, pickName } from "@/lib/catalog";
import { FilterPanel } from "./filter-panel";
import { MobileFilters, SortSelect } from "./listing-controls";
import { ProductGrid } from "./product-card";

type Props = { base: string; params: ListingParams; result: SearchResponse; title: string; showCategories: boolean };

/** Search results and category pages share this layout; all state lives in the URL. */
export async function Listing({ base, params, result, title, showCategories }: Props) {
  const t = await getTranslations("Listing");
  const tb = await getTranslations("Breadcrumb");
  const locale = await getLocale();
  const { total, page, pageSize } = result;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  const defaultSort = params.q ? "relevance" : "best_selling";
  const cat = result.category;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-4">
      {cat && (
        <Breadcrumb className="mb-2">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link href="/" />}>{tb("home")}</BreadcrumbLink>
            </BreadcrumbItem>
            {cat.parent && (
              <>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbLink render={<Link href={`/c/${cat.parent.slug}`} />}>{pickName(cat.parent.name, locale)}</BreadcrumbLink>
                </BreadcrumbItem>
              </>
            )}
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{pickName(cat.name, locale)}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      )}
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{title}</h1>
          <p className="text-sm text-muted-foreground" data-testid="result-count" data-total={total} aria-live="polite">
            {total ? t("resultsRange", { from, to, total }) : t("results", { count: 0 })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <MobileFilters base={base} params={params} facets={result.facets} showCategories={showCategories} total={total} />
          <SortSelect base={base} params={params} defaultSort={defaultSort} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[15rem_1fr]">
        <aside aria-label={t("filters")} className="hidden self-start rounded-lg bg-surface px-4 py-2 shadow-card lg:block">
          <FilterPanel base={base} params={params} facets={result.facets} showCategories={showCategories} />
        </aside>

        <div>
          {result.items.length ? (
            <ProductGrid products={result.items} className="xl:grid-cols-4" />
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-lg bg-surface px-6 py-16 text-center shadow-card">
              <SearchX className="size-10 text-muted-foreground" aria-hidden />
              <h2 className="text-lg font-semibold">{t("emptyTitle")}</h2>
              <p className="max-w-md text-sm text-muted-foreground">{t("emptyBody")}</p>
              <Link href={listingHref(base, { q: params.q }, {})} className="mt-2 rounded-md bg-cta px-4 py-2 text-sm font-semibold text-cta-foreground hover:bg-cta-hover">
                {t("clearAll")}
              </Link>
            </div>
          )}

          {pages > 1 && (
            <nav aria-label={t("pagination")} className="mt-6 flex flex-wrap items-center justify-center gap-1 text-sm">
              {page > 1 && (
                <Link href={listingHref(base, params, { page: String(page - 1) })} rel="prev" className="rounded-md border bg-surface px-3 py-1.5 hover:bg-muted">
                  {t("prev")}
                </Link>
              )}
              {Array.from({ length: pages }, (_, i) => i + 1)
                .filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 2)
                .map((n, i, arr) => (
                  <span key={n} className="flex items-center gap-1">
                    {i > 0 && n - arr[i - 1]! > 1 && <span aria-hidden>…</span>}
                    <Link
                      href={listingHref(base, params, { page: n === 1 ? null : String(n) })}
                      aria-label={t("pageN", { n })}
                      aria-current={n === page ? "page" : undefined}
                      className="min-w-8 rounded-md border bg-surface px-2.5 py-1.5 text-center hover:bg-muted aria-[current=page]:border-foreground aria-[current=page]:font-semibold"
                    >
                      {n}
                    </Link>
                  </span>
                ))}
              {page < pages && (
                <Link href={listingHref(base, params, { page: String(page + 1) })} rel="next" className="rounded-md border bg-surface px-3 py-1.5 hover:bg-muted">
                  {t("next")}
                </Link>
              )}
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
