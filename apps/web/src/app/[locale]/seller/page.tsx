import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { SellerOverviewDto } from "@repo/contracts";
import { NoAccess } from "@/components/seller/no-access";
import { Panel, StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/seller">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Seller" });
  return { title: t("center"), robots: { index: false } };
}

export default async function SellerOverviewPage() {
  await requireMe("/seller");
  const t = await getTranslations("Seller");
  const data = await sellerGet<SellerOverviewDto>("/api/seller/overview");
  if (!data) return <NoAccess kind="seller" />;
  const counts = [
    { key: "active", n: data.counts.active },
    { key: "draft", n: data.counts.draft },
    { key: "archived", n: data.counts.archived },
  ] as const;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold" data-testid="seller-store-name">
            {data.store.name}
          </h1>
          <p className="text-sm text-muted-foreground">/{data.store.slug}</p>
        </div>
        <Link href="/seller/products/new" className="rounded-full bg-cta px-5 py-2 text-sm font-semibold text-cta-foreground hover:bg-cta-hover">
          {t("addProduct")}
        </Link>
      </header>
      {data.store.status === "suspended" ? (
        <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {t("suspended")}
        </p>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2" aria-label={t("ordersWaiting")}>
        {(["to_pack", "to_ship"] as const).map((tab) => (
          <li key={tab}>
            <Link href={{ pathname: "/seller/orders", query: { tab } }} className="block rounded-lg border bg-surface p-4 hover:shadow-sm" data-testid={`waiting-${tab}`}>
              <span className="text-3xl font-semibold">{tab === "to_pack" ? data.orders.toPack : data.orders.toShip}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{t(`waiting.${tab}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <ul className="grid gap-3 sm:grid-cols-3">
        {counts.map(({ key, n }) => (
          <li key={key}>
            <Link href={{ pathname: "/seller/products", query: { status: key } }} className="block rounded-lg border bg-surface p-4 hover:shadow-sm">
              <span className="text-3xl font-semibold">{n}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{t(`status.${key}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Panel title={t("lowStockTitle")}>
        {data.lowStock.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("lowStockNone")}</p>
        ) : (
          <ul className="divide-y text-sm">
            {data.lowStock.map((r) => (
              <li key={r.sku} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/seller/products/${r.productId}`} className="min-w-0 truncate hover:underline">
                  {r.title} <span className="text-muted-foreground">· {r.sku}</span>
                </Link>
                <StatusPill status={r.available > 0 ? "pending" : "failed"} label={t("availableCount", { count: r.available })} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
