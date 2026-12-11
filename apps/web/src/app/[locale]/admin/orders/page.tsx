import { getLocale, getTranslations } from "next-intl/server";
import type { AdminOrderList, OrderStatus } from "@repo/contracts";
import { Empty, FilterTabs, PageTitle, Pager, SearchForm, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Link } from "@/i18n/navigation";
import { oneOf, qs, str } from "@/lib/admin";
import { adminMetadata } from "@/lib/admin-meta";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

const STATUSES: OrderStatus[] = ["pending_payment", "paid", "processing", "completed", "cancelled"];
export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/orders">) => adminMetadata(params, "navOrders");

export default async function AdminOrdersPage({ searchParams }: PageProps<"/[locale]/admin/orders">) {
  await requireMe("/admin/orders");
  const sp = await searchParams;
  const status = oneOf(sp.status, STATUSES);
  const q = str(sp.q);
  const list = await sellerGet<AdminOrderList>(`/api/admin/orders?${qs({ status, q, page: pageParam(sp.page) })}`);
  if (!list) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const to = await getTranslations("Orders");
  const locale = await getLocale();

  return (
    <>
      <PageTitle>{t("navOrders")}</PageTitle>
      <FilterTabs pathname="/admin/orders" param="status" value={status} keep={{ q }} options={[{ value: undefined, label: t("all") }, ...STATUSES.map((s) => ({ value: s, label: to(`status.${s}`) }))]} />
      <SearchForm defaultValue={q} keep={{ status }} placeholder={t("orders.search")} />
      {list.items.length === 0 ? (
        <Empty>{t("empty")}</Empty>
      ) : (
        <div className={tableWrap}>
          <table className={tableClass}>
            <thead>
              <tr>
                <th>{t("orders.number")}</th>
                <th>{t("orders.customer")}</th>
                <th>{t("status.label")}</th>
                <th>{t("orders.payment")}</th>
                <th className="text-right">{t("orders.total")}</th>
                <th>{t("date")}</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((o) => (
                <tr key={o.id} data-testid="admin-order" data-number={o.number}>
                  <td>
                    <Link href={`/admin/orders/${o.id}`} className="font-medium hover:underline">
                      {o.number}
                    </Link>
                    <span className="block text-xs text-muted-foreground">{t("orders.stores", { count: o.stores })}</span>
                  </td>
                  <td>
                    {o.customer.name}
                    <span className="block text-xs text-muted-foreground">{o.customer.email}</span>
                  </td>
                  <td>{to(`status.${o.status}`)}</td>
                  <td>{o.paymentStatus ? to(`payment.${o.paymentStatus}`) : "—"}</td>
                  <td className="text-right tabular-nums">
                    {money(o.total, locale)}
                    {o.refunded.amount > 0 ? <span className="block text-xs text-deal">{t("orders.refunded", { amount: money(o.refunded, locale) })}</span> : null}
                  </td>
                  <td>{formatDateTime(o.createdAt, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager pathname="/admin/orders" keep={{ status, q }} page={list.page} pageCount={list.pageCount} total={list.total} />
    </>
  );
}
