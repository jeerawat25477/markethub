import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SELLER_RETURN_TABS, type SellerReturnList, type SellerReturnTab } from "@repo/contracts";
import { NoAccess } from "@/components/seller/no-access";
import { ReturnView } from "@/components/seller/return-view";
import { Panel } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";
import { cn } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/[locale]/seller/returns">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "SellerReturns" });
  return { title: t("title"), robots: { index: false } };
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function SellerReturnsPage({ searchParams }: PageProps<"/[locale]/seller/returns">) {
  await requireMe("/seller/returns");
  const sp = await searchParams;
  const tab: SellerReturnTab = (SELLER_RETURN_TABS as readonly string[]).includes(one(sp.tab) ?? "") ? (one(sp.tab) as SellerReturnTab) : "requested";
  const page = pageParam(sp.page);
  const data = await sellerGet<SellerReturnList>(`/api/seller/returns?tab=${tab}&page=${page}`);
  if (!data) return <NoAccess kind="seller" />;
  const t = await getTranslations("SellerReturns");

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <nav aria-label={t("tabs")} className="flex gap-1 overflow-x-auto border-b">
        {SELLER_RETURN_TABS.map((key) => (
          <Link
            key={key}
            href={{ pathname: "/seller/returns", query: { tab: key } }}
            aria-current={tab === key ? "page" : undefined}
            className={cn("flex shrink-0 items-center gap-1 border-b-2 px-3 py-2 text-sm", tab === key ? "border-cta font-semibold" : "border-transparent text-muted-foreground")}
            data-testid={`return-tab-${key}`}
          >
            {t(`tab.${key}`)}
            {(key === "requested" || key === "shipped_back") && data.counts[key] > 0 && <span className="rounded-full bg-muted px-1.5 text-xs">{data.counts[key]}</span>}
          </Link>
        ))}
      </nav>
      <Panel>
        {data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="divide-y">
            {data.items.map((r) => (
              <li key={r.id} className="py-3 first:pt-0">
                <ReturnView ret={r} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
