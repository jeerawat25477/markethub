import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { type FinanceSummary, type LedgerEntryList, MONTH_PATTERN } from "@repo/contracts";
import { NoAccess } from "@/components/seller/no-access";
import { Panel, secondaryButton } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";
import { cn } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/[locale]/seller/finance">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "SellerFinance" });
  return { title: t("title"), robots: { index: false } };
}

export default async function SellerFinancePage({ searchParams }: PageProps<"/[locale]/seller/finance">) {
  await requireMe("/seller/finance");
  const sp = await searchParams;
  const raw = typeof sp.month === "string" ? sp.month : "";
  const month = new RegExp(MONTH_PATTERN).test(raw) ? raw : "";
  const page = pageParam(sp.page);
  const q = month ? `month=${month}&` : "";
  const [summary, entries] = await Promise.all([
    sellerGet<FinanceSummary>(`/api/seller/finance/summary?${q}`),
    sellerGet<LedgerEntryList>(`/api/seller/finance/entries?${q}page=${page}`),
  ]);
  if (!summary || !entries) return <NoAccess kind="seller" />;
  const t = await getTranslations("SellerFinance");
  const locale = await getLocale();
  const m = (a: { amount: number; currency: "THB" }) => money(a, locale);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="rounded-lg border border-cta/40 bg-cta/10 p-3 text-sm" role="note">
        {t("noTransfer")}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Panel>
          <p className="text-sm text-muted-foreground">{t("pending")}</p>
          <p className="text-2xl font-semibold" data-testid="finance-pending">
            {m(summary.pending)}
          </p>
          <p className="text-xs text-muted-foreground">{t("pendingHint")}</p>
        </Panel>
        <Panel>
          <p className="text-sm text-muted-foreground">{t("available")}</p>
          <p className={cn("text-2xl font-semibold", summary.available.amount < 0 && "text-deal")} data-testid="finance-available">
            {m(summary.available)}
          </p>
        </Panel>
      </div>

      <Panel>
        <form className="mb-4 flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm">
            <span className="font-medium">{t("month")}</span>
            <input type="month" name="month" defaultValue={summary.month} className="h-10 rounded-lg border bg-background px-2.5 text-sm" />
          </label>
          <button type="submit" className={secondaryButton}>
            {t("show")}
          </button>
          <a href={`/api/seller/finance/report.csv?month=${summary.month}`} className={cn(secondaryButton, "ml-auto")} data-testid="finance-csv" download>
            {t("csv")}
          </a>
        </form>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2" data-testid="finance-month">
          <Row label={t("sales")} value={m(summary.sales)} />
          <Row label={t("commission", { rate: summary.commissionRate })} value={`−${m(summary.commission)}`} />
          <Row label={t("refunds")} value={`−${m(summary.refunds)}`} />
          <Row label={t("commissionBack")} value={`+${m(summary.commissionBack)}`} />
          <Row label={t("net")} value={m(summary.net)} strong />
        </dl>
      </Panel>

      <Panel title={t("entries")}>
        {entries.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="finance-entries">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">{t("date")}</th>
                  <th className="py-2 pr-3 font-medium">{t("type")}</th>
                  <th className="py-2 pr-3 font-medium">{t("order")}</th>
                  <th className="py-2 pr-3 font-medium">{t("bucket")}</th>
                  <th className="py-2 text-right font-medium">{t("amount")}</th>
                </tr>
              </thead>
              <tbody>
                {entries.items.map((e) => (
                  <tr key={e.id} className="border-b last:border-b-0">
                    <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(e.createdAt, locale)}</td>
                    <td className="py-2 pr-3">{t(`types.${e.type}`)}</td>
                    <td className="py-2 pr-3">
                      {e.sellerOrderId && e.orderNumber ? (
                        <Link href={`/seller/orders/${e.sellerOrderId}`} className="underline underline-offset-4 hover:no-underline">
                          {e.orderNumber}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2 pr-3">{t(`buckets.${e.bucket}`)}</td>
                    <td className={cn("py-2 text-right tabular-nums", e.amount.amount < 0 && "text-deal")}>{m(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {entries.pageCount > 1 && (
          <nav className="mt-4 flex justify-between text-sm" aria-label={t("pageOf", { page, count: entries.pageCount })}>
            {page > 1 ? <Link href={{ pathname: "/seller/finance", query: { month: summary.month, page: page - 1 } }}>← {t("prev")}</Link> : <span />}
            <span>{t("pageOf", { page, count: entries.pageCount })}</span>
            {page < entries.pageCount ? <Link href={{ pathname: "/seller/finance", query: { month: summary.month, page: page + 1 } }}>{t("next")} →</Link> : <span />}
          </nav>
        )}
      </Panel>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between", strong && "border-t pt-1 font-semibold sm:col-span-2")}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
