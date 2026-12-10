import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { OrderList } from "@repo/contracts";
import { ProductImage } from "@/components/catalog/product-image";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { Link } from "@/i18n/navigation";
import { apiGet } from "@/lib/api";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/account/orders">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Orders" });
  return { title: t("title"), robots: { index: false } };
}

export default async function OrdersPage({ searchParams }: PageProps<"/[locale]/account/orders">) {
  await requireMe("/account/orders");
  const t = await getTranslations("Orders");
  const locale = await getLocale();
  const raw = Number((await searchParams).page);
  const page = Number.isInteger(raw) && raw >= 1 && raw <= 1000 ? raw : 1;
  const list = (await apiGet<OrderList>(`/api/orders?page=${page}`, { auth: true }))!;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {list.items.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-surface px-4 py-10 text-center" data-testid="orders-empty">
          <p className="font-semibold">{t("empty")}</p>
          <Link href="/" className="mt-3 inline-block rounded-full bg-cta px-4 py-2 text-sm font-semibold text-cta-foreground hover:bg-cta-hover">
            {t("startShopping")}
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {list.items.map((o) => (
            <li key={o.id} className="rounded-lg border bg-surface" data-testid="order-row">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-4 py-2 text-xs text-muted-foreground">
                <span>{t("placedOn", { date: formatDateTime(o.createdAt, locale) })}</span>
                <span data-testid="order-number">{t("number", { number: o.number })}</span>
              </div>
              <div className="flex items-center gap-3 p-4">
                <div className="relative size-14 shrink-0 overflow-hidden rounded-md bg-muted">
                  {o.firstItem.image && <ProductImage src={o.firstItem.image.url} alt={o.firstItem.image.alt} fill sizes="56px" className="object-contain" />}
                </div>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="line-clamp-1 font-medium">{o.firstItem.title}</p>
                  <p className="text-muted-foreground">
                    {t("items", { count: o.itemCount })} · {t("stores", { count: o.storeCount })}
                  </p>
                  <OrderStatusBadge status={o.status} />
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-sm">
                  <span className="font-semibold">{money(o.total, locale)}</span>
                  <Link href={`/account/orders/${o.id}`} className="font-medium underline underline-offset-4 hover:no-underline">
                    {t("view")}
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.pageCount > 1 && (
        <nav className="flex items-center justify-between text-sm" aria-label={t("page", { page: list.page, count: list.pageCount })}>
          {list.page > 1 ? <Link href={{ pathname: "/account/orders", query: { page: list.page - 1 } }}>{t("previous")}</Link> : <span />}
          <span>{t("page", { page: list.page, count: list.pageCount })}</span>
          {list.page < list.pageCount ? <Link href={{ pathname: "/account/orders", query: { page: list.page + 1 } }}>{t("next")}</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
