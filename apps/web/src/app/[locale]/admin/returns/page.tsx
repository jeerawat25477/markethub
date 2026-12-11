import { getLocale, getTranslations } from "next-intl/server";
import { type AdminReturnList, RETURN_ANSWER_DAYS, RETURN_RECEIVE_DAYS, type ReturnStatus } from "@repo/contracts";
import { AdminAction } from "@/components/admin/admin-action";
import { Empty, FilterTabs, PageTitle, Pager, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { oneOf, qs } from "@/lib/admin";
import { adminMetadata } from "@/lib/admin-meta";
import { formatDateTime } from "@/lib/orders";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

const STATUSES: ReturnStatus[] = ["requested", "approved", "shipped_back", "refunded", "rejected", "cancelled"];
export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/returns">) => adminMetadata(params, "navReturns");

export default async function AdminReturnsPage({ searchParams }: PageProps<"/[locale]/admin/returns">) {
  await requireMe("/admin/returns");
  const sp = await searchParams;
  const status = oneOf(sp.status, STATUSES);
  const stale = oneOf(sp.stale, ["1"] as const);
  const list = await sellerGet<AdminReturnList>(`/api/admin/returns?${qs({ status, stale, page: pageParam(sp.page) })}`);
  if (!list) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const tr = await getTranslations("AfterSales");
  const locale = await getLocale();

  return (
    <>
      <PageTitle>{t("navReturns")}</PageTitle>
      <p className="text-sm text-muted-foreground">{t("returns.note", { answer: RETURN_ANSWER_DAYS, receive: RETURN_RECEIVE_DAYS })}</p>
      <FilterTabs pathname="/admin/returns" param="stale" value={stale} keep={{ status }} options={[{ value: undefined, label: t("all") }, { value: "1", label: t("returns.overdue") }]} />
      <FilterTabs pathname="/admin/returns" param="status" value={status} keep={{ stale }} options={[{ value: undefined, label: t("returns.anyStatus") }, ...STATUSES.map((s) => ({ value: s, label: t(`returns.status.${s}`) }))]} />
      {list.items.length === 0 ? (
        <Empty>{t("empty")}</Empty>
      ) : (
        <div className={tableWrap}>
          <table className={tableClass}>
            <thead>
              <tr>
                <th>{t("orders.number")}</th>
                <th>{t("payments.store")}</th>
                <th>{t("status.label")}</th>
                <th>{t("payments.reason")}</th>
                <th>{t("date")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.items.map((r) => (
                <tr key={r.id} data-testid="admin-return" data-stale={r.stale ? "1" : "0"}>
                  <td>
                    <Link href={`/admin/orders/${r.order.id}`} className="hover:underline">
                      {r.order.number}
                    </Link>
                    <span className="block text-xs text-muted-foreground">{t("returns.units", { count: r.units })}</span>
                  </td>
                  <td>
                    <Link href={`/admin/stores/${r.store.id}`} className="hover:underline">
                      {r.store.name}
                    </Link>
                  </td>
                  <td className="space-y-1">
                    <StatusPill status={r.status === "refunded" ? "completed" : r.status === "rejected" ? "rejected" : "pending"} label={t(`returns.status.${r.status}`)} />
                    {r.stale ? <span className="block text-xs font-semibold text-deal">{t("returns.overdue")}</span> : null}
                  </td>
                  <td>{tr.has(`reasons.${r.reason}`) ? tr(`reasons.${r.reason}` as never) : r.reason}</td>
                  <td>{formatDateTime(r.createdAt, locale)}</td>
                  <td>
                    {r.stale && r.status === "requested" ? (
                      <div className="flex flex-wrap gap-1">
                        <AdminAction
                          path={`/api/admin/returns/${r.id}/approve`}
                          label={t("returns.approve")}
                          done={t("returns.approved")}
                          testId="return-approve"
                          dialog={{ title: t("returns.actTitle", { number: r.order.number }), body: t("returns.actBody"), confirm: t("returns.approve") }}
                        />
                        <AdminAction
                          path={`/api/admin/returns/${r.id}/reject`}
                          label={t("returns.reject")}
                          done={t("returns.rejected")}
                          testId="return-reject"
                          dialog={{ title: t("returns.actTitle", { number: r.order.number }), body: t("returns.actBody"), confirm: t("returns.reject"), reason: true }}
                        />
                      </div>
                    ) : r.stale && r.status === "shipped_back" ? (
                      <AdminAction
                        path={`/api/admin/returns/${r.id}/receive`}
                        label={t("returns.receive")}
                        done={t("returns.received")}
                        testId="return-receive"
                        dialog={{
                          title: t("returns.actTitle", { number: r.order.number }),
                          body: t("returns.receiveBody"),
                          confirm: t("returns.receive"),
                          checkbox: { name: "restock", label: t("returns.restock"), defaultChecked: true },
                        }}
                      />
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager pathname="/admin/returns" keep={{ status, stale }} page={list.page} pageCount={list.pageCount} total={list.total} />
    </>
  );
}
