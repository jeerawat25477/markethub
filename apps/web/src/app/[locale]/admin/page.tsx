import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { Dashboard } from "@repo/contracts";
import { SalesChart } from "@/components/admin/sales-chart";
import { FilterTabs, PageTitle } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Panel } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { oneOf } from "@/lib/admin";
import { money } from "@/lib/catalog";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

const RANGES = ["7", "30", "90"] as const;

export async function generateMetadata({ params }: PageProps<"/[locale]/admin">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Admin" });
  return { title: t("navDashboard"), robots: { index: false } };
}

export default async function AdminDashboardPage({ searchParams }: PageProps<"/[locale]/admin">) {
  await requireMe("/admin");
  const days = oneOf((await searchParams).days, RANGES) ?? "30";
  const data = await sellerGet<Dashboard>(`/api/admin/dashboard?days=${days}`);
  if (!data) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();
  const tiles: [string, string, string][] = [
    ["netSales", money(data.netSales, locale), t("dash.netSalesHint")],
    ["paidOrders", data.paidOrders.toLocaleString(locale), ""],
    ["newCustomers", data.newCustomers.toLocaleString(locale), ""],
    ["commission", money(data.commission, locale), ""],
    ["activeProducts", data.activeProducts.toLocaleString(locale), t("dash.activeProductsHint")],
  ];
  const todo: [keyof Dashboard["todo"], string][] = [
    ["applications", "/admin/seller-applications"],
    ["productsToReview", "/admin/products"],
    ["staleReturns", "/admin/returns?stale=1"],
    ["failedJobs", "/admin/queues"],
  ];

  return (
    <>
      <PageTitle>{t("navDashboard")}</PageTitle>
      <FilterTabs pathname="/admin" param="days" value={days} options={RANGES.map((r) => ({ value: r, label: t("dash.days", { days: r }) }))} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {tiles.map(([key, value, hint]) => (
          <Panel key={key} className="p-4">
            <p className="text-sm text-muted-foreground">{t(`dash.${key}`)}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums" data-testid={`kpi-${key}`}>
              {value}
            </p>
            {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
          </Panel>
        ))}
      </div>
      <Panel>
        <SalesChart
          daily={data.daily}
          locale={locale}
          labels={{ title: t("dash.chartTitle", { days: data.days }), table: t("dash.asTable"), date: t("dash.date"), sales: t("dash.sales"), orders: t("dash.orders") }}
        />
      </Panel>
      <Panel title={t("dash.todo")}>
        <ul className="grid gap-2 sm:grid-cols-2">
          {todo.map(([key, href]) => (
            <li key={key}>
              <Link href={href} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm hover:bg-muted" data-testid={`todo-${key}`}>
                <span>{t(`dash.${key}`)}</span>
                <span className={data.todo[key] > 0 ? "rounded-full bg-deal px-2 text-xs font-semibold text-white" : "text-muted-foreground"}>{data.todo[key]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
