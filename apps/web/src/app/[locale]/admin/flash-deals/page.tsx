import { getLocale, getTranslations } from "next-intl/server";
import type { AdminFlashDeal, AdminFlashDealList } from "@repo/contracts";
import { AdminAction } from "@/components/admin/admin-action";
import { type AdminField, AdminForm } from "@/components/admin/admin-form";
import { Empty, FilterTabs, PageTitle, Pager, SearchForm, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Link } from "@/i18n/navigation";
import { oneOf, qs, str } from "@/lib/admin";
import { adminMetadata } from "@/lib/admin-meta";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

const STATUSES = ["running", "upcoming", "ended"] as const;
export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/flash-deals">) => adminMetadata(params, "navDeals");

export default async function AdminFlashDealsPage({ searchParams }: PageProps<"/[locale]/admin/flash-deals">) {
  await requireMe("/admin/flash-deals");
  const sp = await searchParams;
  const status = oneOf(sp.status, STATUSES) ?? "running";
  const q = str(sp.q);
  const list = await sellerGet<AdminFlashDealList>(`/api/admin/flash-deals?${qs({ status, q, page: pageParam(sp.page) })}`);
  if (!list) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();
  const fields = (d?: AdminFlashDeal): AdminField[] => [
    ...(d ? [] : [{ name: "sku", label: t("deal.sku"), type: "text", required: true, maxLength: 64, hint: t("deal.skuHint") } as AdminField]),
    { name: "dealAmount", label: t("deal.price"), type: "baht", required: true, min: 0.01, defaultValue: d?.dealPrice.amount, hint: d ? t("deal.normal", { price: money(d.price, locale) }) : t("deal.priceHint") },
    { name: "startsAt", label: t("startsAt"), type: "datetime", required: true, defaultValue: d?.startsAt },
    { name: "endsAt", label: t("endsAt"), type: "datetime", required: true, defaultValue: d?.endsAt },
  ];

  return (
    <>
      <PageTitle action={<AdminForm path="/api/admin/flash-deals" label={t("add")} title={t("deal.addTitle")} description={t("deal.addBody")} submit={t("save")} done={t("saved")} fields={fields()} testId="deal-add" variant="primary" />}>
        {t("navDeals")}
      </PageTitle>
      <FilterTabs pathname="/admin/flash-deals" param="status" value={status} keep={{ q }} options={STATUSES.map((s) => ({ value: s, label: t(`deal.${s}`) }))} />
      <SearchForm defaultValue={q} keep={{ status }} placeholder={t("deal.search")} />
      {list.items.length === 0 ? (
        <Empty>{t("empty")}</Empty>
      ) : (
        <div className={tableWrap}>
          <table className={tableClass}>
            <thead>
              <tr>
                <th>{t("deal.product")}</th>
                <th className="text-right">{t("deal.price")}</th>
                <th>{t("deal.window")}</th>
                <th>
                  <span className="sr-only">{t("actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((d) => (
                <tr key={d.id} data-testid="admin-deal" data-sku={d.sku} data-status={d.status}>
                  <td>
                    <Link href={`/p/${d.product.slug}`} className="font-medium hover:underline">
                      {d.product.title}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {d.sku}
                      {Object.values(d.options).length ? ` · ${Object.values(d.options).join(" / ")}` : ""} · {d.store.name}
                    </span>
                  </td>
                  <td className="text-right tabular-nums">
                    <span className="font-medium">{money(d.dealPrice, locale)}</span>
                    <span className="block text-xs text-muted-foreground line-through">{money(d.price, locale)}</span>
                  </td>
                  <td className="text-xs">
                    {formatDateTime(d.startsAt, locale)}
                    <br />– {formatDateTime(d.endsAt, locale)}
                  </td>
                  <td>
                    <div className="flex justify-end gap-2">
                      {d.status === "upcoming" ? (
                        <>
                          <AdminForm path={`/api/admin/flash-deals/${d.id}`} method="PATCH" label={t("edit")} title={t("deal.editTitle", { sku: d.sku })} submit={t("save")} done={t("saved")} fields={fields(d)} testId="deal-edit" />
                          <AdminAction
                            path={`/api/admin/flash-deals/${d.id}`}
                            method="DELETE"
                            label={t("delete")}
                            done={t("deleted")}
                            testId="deal-delete"
                            dialog={{ title: t("deleteTitle", { name: d.sku }), body: t("deleteBody"), confirm: t("delete") }}
                          />
                        </>
                      ) : null}
                      {d.status === "running" ? (
                        <AdminAction
                          path={`/api/admin/flash-deals/${d.id}/end`}
                          label={t("deal.end")}
                          done={t("saved")}
                          testId="deal-end"
                          dialog={{ title: t("deal.endTitle", { sku: d.sku }), body: t("deal.endBody"), confirm: t("deal.end") }}
                        />
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager pathname="/admin/flash-deals" keep={{ status, q }} page={list.page} pageCount={list.pageCount} total={list.total} />
    </>
  );
}
