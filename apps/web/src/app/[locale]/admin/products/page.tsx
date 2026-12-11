import { getLocale, getTranslations } from "next-intl/server";
import { ADMIN_PRODUCT_TABS, type AdminProductList } from "@repo/contracts";
import { Empty, FilterTabs, PageTitle, Pager, SearchForm } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { oneOf, qs, str } from "@/lib/admin";
import { adminMetadata } from "@/lib/admin-meta";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/products">) => adminMetadata(params, "navProducts");

export default async function AdminProductsPage({ searchParams }: PageProps<"/[locale]/admin/products">) {
  await requireMe("/admin/products");
  const sp = await searchParams;
  const status = oneOf(sp.status, ADMIN_PRODUCT_TABS) ?? "pending_review";
  const q = str(sp.q);
  const list = await sellerGet<AdminProductList>(`/api/admin/products?${qs({ status, q, page: pageParam(sp.page) })}`);
  if (!list) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();

  return (
    <>
      <PageTitle>{t("navProducts")}</PageTitle>
      <FilterTabs
        pathname="/admin/products"
        param="status"
        value={status}
        keep={{ q }}
        options={ADMIN_PRODUCT_TABS.map((s) => ({ value: s, label: t(`products.tab.${s}`), count: list.counts[s] }))}
      />
      <SearchForm defaultValue={q} keep={{ status }} placeholder={t("products.search")} />
      {list.items.length === 0 ? (
        <Empty>{t(status === "pending_review" ? "products.queueEmpty" : "empty")}</Empty>
      ) : (
        <ul className="space-y-2">
          {list.items.map((p) => (
            <li key={p.id} className="flex items-center gap-3 rounded-lg border bg-surface p-3 text-sm" data-testid="admin-product" data-title={p.title}>
              {p.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.image} alt="" className="size-14 shrink-0 rounded-md border object-cover" />
              ) : (
                <div className="size-14 shrink-0 rounded-md border bg-muted" />
              )}
              <div className="min-w-0 flex-1">
                <Link href={`/admin/products/${p.id}`} className="font-medium hover:underline">
                  {p.title}
                </Link>
                <p className="text-muted-foreground">
                  {p.store.name}
                  {p.priceFrom ? ` · ${t("products.from", { price: money(p.priceFrom, locale) })}` : ""}
                </p>
                <p className="text-xs text-muted-foreground">
                  {p.submittedAt && status === "pending_review"
                    ? t("products.submitted", { date: formatDateTime(p.submittedAt, locale) })
                    : t("updatedAt", { date: formatDateTime(p.updatedAt, locale) })}
                </p>
                {p.rejectReason ? <p className="text-destructive">{t("reasonShown", { reason: p.rejectReason })}</p> : null}
              </div>
              <StatusPill status={p.status} label={t(`products.tab.${p.status}`)} />
            </li>
          ))}
        </ul>
      )}
      <Pager pathname="/admin/products" keep={{ status, q }} page={list.page} pageCount={list.pageCount} total={list.total} />
    </>
  );
}
