import { getLocale, getTranslations } from "next-intl/server";
import type { AdminPaymentList, AdminRefundList, PaymentStatus } from "@repo/contracts";
import { Empty, FilterTabs, PageTitle, Pager, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Link } from "@/i18n/navigation";
import { oneOf, qs } from "@/lib/admin";
import { adminMetadata } from "@/lib/admin-meta";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

const STATUSES: PaymentStatus[] = ["pending", "succeeded", "failed", "partially_refunded", "refunded"];
export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/payments">) => adminMetadata(params, "navPayments");

export default async function AdminPaymentsPage({ searchParams }: PageProps<"/[locale]/admin/payments">) {
  await requireMe("/admin/payments");
  const sp = await searchParams;
  const view = oneOf(sp.view, ["refunds"] as const);
  const status = oneOf(sp.status, STATUSES);
  const page = pageParam(sp.page);
  const t = await getTranslations("Admin");
  const to = await getTranslations("Orders");
  const locale = await getLocale();
  const viewTabs = <FilterTabs pathname="/admin/payments" param="view" value={view} options={[{ value: undefined, label: t("payments.payments") }, { value: "refunds", label: t("payments.refunds") }]} />;

  if (view === "refunds") {
    const list = await sellerGet<AdminRefundList>(`/api/admin/refunds?${qs({ page })}`);
    if (!list) return <NoAccess kind="admin" />;
    return (
      <>
        <PageTitle>{t("navPayments")}</PageTitle>
        {viewTabs}
        {list.items.length === 0 ? (
          <Empty>{t("empty")}</Empty>
        ) : (
          <div className={tableWrap}>
            <table className={tableClass}>
              <thead>
                <tr>
                  <th>{t("orders.number")}</th>
                  <th>{t("payments.store")}</th>
                  <th className="text-right">{t("orders.amount")}</th>
                  <th>{t("payments.reason")}</th>
                  <th>{t("date")}</th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((r) => (
                  <tr key={r.id} data-testid="admin-refund">
                    <td>
                      <Link href={`/admin/orders/${r.order.id}`} className="hover:underline">
                        {r.order.number}
                      </Link>
                    </td>
                    <td>{r.store ?? "—"}</td>
                    <td className="text-right tabular-nums">{money(r.amount, locale)}</td>
                    <td>
                      {r.reason}
                      {r.fromReturn ? <span className="block text-xs text-muted-foreground">{t("payments.fromReturn")}</span> : null}
                    </td>
                    <td>{formatDateTime(r.createdAt, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager pathname="/admin/payments" keep={{ view }} page={list.page} pageCount={list.pageCount} total={list.total} />
      </>
    );
  }

  const list = await sellerGet<AdminPaymentList>(`/api/admin/payments?${qs({ status, page })}`);
  if (!list) return <NoAccess kind="admin" />;
  return (
    <>
      <PageTitle>{t("navPayments")}</PageTitle>
      {viewTabs}
      <FilterTabs pathname="/admin/payments" param="status" value={status} options={[{ value: undefined, label: t("all") }, ...STATUSES.map((s) => ({ value: s, label: to(`payment.${s}`) }))]} />
      {list.items.length === 0 ? (
        <Empty>{t("empty")}</Empty>
      ) : (
        <div className={tableWrap}>
          <table className={tableClass}>
            <thead>
              <tr>
                <th>{t("orders.number")}</th>
                <th>{t("orders.provider")}</th>
                <th>{t("status.label")}</th>
                <th className="text-right">{t("orders.amount")}</th>
                <th className="text-right">{t("payments.refunded")}</th>
                <th>{t("date")}</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((p) => (
                <tr key={p.id} data-testid="admin-payment">
                  <td>
                    <Link href={`/admin/orders/${p.order.id}`} className="hover:underline">
                      {p.order.number}
                    </Link>
                  </td>
                  <td>
                    {p.provider}
                    <span className="block font-mono text-xs text-muted-foreground">{p.providerRef}</span>
                  </td>
                  <td>{to(`payment.${p.status}`)}</td>
                  <td className="text-right tabular-nums">{money(p.amount, locale)}</td>
                  <td className="text-right tabular-nums">{p.refunded.amount ? money(p.refunded, locale) : "—"}</td>
                  <td>{formatDateTime(p.createdAt, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager pathname="/admin/payments" keep={{ status }} page={list.page} pageCount={list.pageCount} total={list.total} />
    </>
  );
}
