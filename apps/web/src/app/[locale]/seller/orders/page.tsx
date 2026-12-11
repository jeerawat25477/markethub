import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { SELLER_ORDER_TABS, type SellerOrderList, type SellerOrderTab } from "@repo/contracts";
import { NoAccess } from "@/components/seller/no-access";
import { Panel, StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";
import { cn } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/[locale]/seller/orders">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "SellerOrders" });
  return { title: t("title"), robots: { index: false } };
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function SellerOrdersPage({ searchParams }: PageProps<"/[locale]/seller/orders">) {
  await requireMe("/seller/orders");
  const sp = await searchParams;
  const tab: SellerOrderTab = (SELLER_ORDER_TABS as readonly string[]).includes(one(sp.tab) ?? "") ? (one(sp.tab) as SellerOrderTab) : "to_pack";
  const q = (one(sp.q) ?? "").slice(0, 40);
  const page = pageParam(sp.page);
  const query = new URLSearchParams({ tab, page: String(page), ...(q ? { q } : {}) });
  const data = await sellerGet<SellerOrderList>(`/api/seller/orders?${query}`);
  if (!data) return <NoAccess kind="seller" />;
  const t = await getTranslations("SellerOrders");
  const locale = await getLocale();

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <nav aria-label={t("tabs")} className="flex gap-1 overflow-x-auto border-b">
        {SELLER_ORDER_TABS.map((key) => (
          <Link
            key={key}
            href={{ pathname: "/seller/orders", query: { tab: key, ...(q ? { q } : {}) } }}
            aria-current={tab === key ? "page" : undefined}
            className={cn(
              "-mb-px flex items-center gap-1.5 border-b-2 border-transparent px-3 py-2 text-sm whitespace-nowrap hover:text-foreground",
              tab === key ? "border-cta font-semibold" : "text-muted-foreground",
            )}
            data-testid={`tab-${key}`}
          >
            {t(`tab.${key}`)}
            {(key === "to_pack" || key === "to_ship") && data.counts[key] > 0 && (
              <span className="rounded-full bg-muted px-1.5 text-xs">{data.counts[key]}</span>
            )}
          </Link>
        ))}
      </nav>
      <form className="flex gap-2" role="search">
        <input type="hidden" name="tab" value={tab} />
        <label htmlFor="order-q" className="sr-only">
          {t("search")}
        </label>
        <input id="order-q" name="q" defaultValue={q} placeholder={t("searchPlaceholder")} className="h-10 w-full max-w-xs rounded-lg border bg-background px-3 text-sm" />
        <button type="submit" className="h-10 rounded-lg border bg-surface px-4 text-sm font-medium hover:bg-muted">
          {t("search")}
        </button>
      </form>
      <Panel>
        {data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="orders-empty">
            {t("empty")}
          </p>
        ) : (
          <ul className="divide-y" data-testid="seller-orders">
            {data.items.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/seller/orders/${o.id}`}
                  className="grid gap-1 py-3 text-sm hover:bg-muted/50 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-4"
                  data-testid="seller-order-row"
                >
                  <span className="min-w-0">
                    <span className="block font-semibold">{o.orderNumber}</span>
                    <span className="block truncate text-muted-foreground">
                      {o.recipientName} · {t("itemCount", { count: o.itemCount })} · {locale === "en" ? o.shippingName.en : o.shippingName.th}
                    </span>
                    <span className="block text-xs text-muted-foreground">{t("paidAt", { date: formatDateTime(o.paidAt, locale) })}</span>
                  </span>
                  <span className="font-semibold">{money(o.total, locale)}</span>
                  <StatusPill status={o.fulfillmentStatus === "delivered" ? "completed" : o.fulfillmentStatus === "cancelled" ? "rejected" : o.fulfillmentStatus === "unfulfilled" ? "pending" : "processing"} label={t(`fulfillment.${o.fulfillmentStatus}`)} />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {data.pageCount > 1 && (
          <nav aria-label={t("pages")} className="mt-4 flex justify-between text-sm">
            {page > 1 ? <Link href={{ pathname: "/seller/orders", query: { tab, q, page: page - 1 } }}>← {t("prev")}</Link> : <span />}
            <span>{t("pageOf", { page, count: data.pageCount })}</span>
            {page < data.pageCount ? <Link href={{ pathname: "/seller/orders", query: { tab, q, page: page + 1 } }}>{t("next")} →</Link> : <span />}
          </nav>
        )}
      </Panel>
    </div>
  );
}
