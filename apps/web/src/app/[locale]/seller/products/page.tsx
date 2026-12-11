import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { SellerProductList, SellerProductStatus } from "@repo/contracts";
import { ProductImage } from "@/components/catalog/product-image";
import { NoAccess } from "@/components/seller/no-access";
import { StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { money } from "@/lib/catalog";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";
import { cn } from "@/lib/utils";

const FILTERS = ["all", "active", "draft", "archived"] as const;

export async function generateMetadata({ params }: PageProps<"/[locale]/seller/products">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Seller" });
  return { title: t("productsTitle"), robots: { index: false } };
}

export default async function SellerProductsPage({ searchParams }: PageProps<"/[locale]/seller/products">) {
  await requireMe("/seller/products");
  const t = await getTranslations("Seller");
  const locale = await getLocale();
  const sp = await searchParams;
  const status = FILTERS.includes(sp.status as (typeof FILTERS)[number]) && sp.status !== "all" ? (sp.status as SellerProductStatus) : null;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const page = pageParam(sp.page);
  const query = new URLSearchParams({ page: String(page), ...(status && { status }), ...(q && { q }) });
  const list = await sellerGet<SellerProductList>(`/api/seller/products?${query}`);
  if (!list) return <NoAccess kind="seller" />;
  const link = (over: Record<string, string | number>) => ({
    pathname: "/seller/products" as const,
    query: { ...(status && { status }), ...(q && { q }), ...over },
  });

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t("productsTitle")}</h1>
        <Link href="/seller/products/new" className="rounded-full bg-cta px-5 py-2 text-sm font-semibold text-cta-foreground hover:bg-cta-hover" data-testid="add-product">
          {t("addProduct")}
        </Link>
      </header>
      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label={t("filterStatus")} className="flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const active = (status ?? "all") === f;
            return (
              <Link
                key={f}
                href={{ pathname: "/seller/products", query: { ...(f !== "all" && { status: f }), ...(q && { q }) } }}
                aria-current={active ? "page" : undefined}
                className={cn("rounded-full border px-3 py-1 text-sm hover:bg-muted", active && "bg-surface font-semibold shadow-sm")}
              >
                {t(`status.${f}`)}
              </Link>
            );
          })}
        </nav>
        <form role="search" className="ml-auto flex gap-2" action="">
          {status ? <input type="hidden" name="status" value={status} /> : null}
          <label className="sr-only" htmlFor="seller-q">
            {t("searchLabel")}
          </label>
          <input id="seller-q" name="q" defaultValue={q} placeholder={t("searchPlaceholder")} className="h-9 w-56 rounded-lg border bg-background px-2.5 text-sm" />
          <button type="submit" className="h-9 rounded-lg border bg-background px-3 text-sm hover:bg-muted">
            {t("search")}
          </button>
        </form>
      </div>
      {list.items.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-surface px-4 py-10 text-center text-sm text-muted-foreground" data-testid="products-empty">
          {q || status ? t("noMatches") : t("noProducts")}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-surface">
          {list.items.map((p) => (
            <li key={p.id} className="flex items-center gap-3 p-3 text-sm" data-testid="seller-product-row">
              <div className="relative size-14 shrink-0 overflow-hidden rounded-md bg-muted">
                {p.image ? <ProductImage src={p.image} alt="" fill sizes="56px" className="object-contain" /> : null}
              </div>
              <div className="min-w-0 flex-1">
                <Link href={`/seller/products/${p.id}`} className="line-clamp-1 font-medium hover:underline">
                  {p.title}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {t("variantCount", { count: p.variantCount })} · {p.priceMin ? money(p.priceMin, locale) : t("noPrice")} ·{" "}
                  <span className={cn(p.lowStock && "font-medium text-destructive")}>{t("availableCount", { count: p.available })}</span>
                </p>
              </div>
              <StatusPill status={p.status} label={t(`status.${p.status}`)} />
            </li>
          ))}
        </ul>
      )}
      {list.pageCount > 1 && (
        <nav className="flex items-center justify-between text-sm" aria-label={t("pagination")}>
          {list.page > 1 ? <Link href={link({ page: list.page - 1 })}>{t("previous")}</Link> : <span />}
          <span>{t("page", { page: list.page, count: list.pageCount })}</span>
          {list.page < list.pageCount ? <Link href={link({ page: list.page + 1 })}>{t("next")}</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
