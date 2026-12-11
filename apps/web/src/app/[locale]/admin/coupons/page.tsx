import { getLocale, getTranslations } from "next-intl/server";
import type { AdminCouponList } from "@repo/contracts";
import { AdminAction } from "@/components/admin/admin-action";
import { Empty, FilterTabs, PageTitle, Pager, SearchForm, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { StatusPill } from "@/components/seller/ui";
import { oneOf, qs, str } from "@/lib/admin";
import { adminMetadata } from "@/lib/admin-meta";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

const STATES = ["live", "scheduled", "expired", "off", "disabled"] as const;
const PILL = { live: "active", scheduled: "pending", expired: "archived", off: "draft", disabled: "rejected" } as const;
export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/coupons">) => adminMetadata(params, "navCoupons");

export default async function AdminCouponsPage({ searchParams }: PageProps<"/[locale]/admin/coupons">) {
  await requireMe("/admin/coupons");
  const sp = await searchParams;
  const state = oneOf(sp.state, STATES);
  const q = str(sp.q);
  const list = await sellerGet<AdminCouponList>(`/api/admin/coupons?${qs({ state, q, page: pageParam(sp.page) })}`);
  if (!list) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();

  return (
    <>
      <PageTitle>{t("navCoupons")}</PageTitle>
      <p className="text-sm text-muted-foreground">{t("coupon.note")}</p>
      <FilterTabs pathname="/admin/coupons" param="state" value={state} keep={{ q }} options={[{ value: undefined, label: t("all") }, ...STATES.map((s) => ({ value: s, label: t(`coupon.${s}`) }))]} />
      <SearchForm defaultValue={q} keep={{ state }} placeholder={t("coupon.search")} />
      {list.items.length === 0 ? (
        <Empty>{t("empty")}</Empty>
      ) : (
        <div className={tableWrap}>
          <table className={tableClass}>
            <thead>
              <tr>
                <th>{t("coupon.code")}</th>
                <th>{t("coupon.value")}</th>
                <th>{t("coupon.window")}</th>
                <th>{t("coupon.used")}</th>
                <th>{t("status.label")}</th>
                <th>
                  <span className="sr-only">{t("actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((c) => (
                <tr key={c.id} data-testid="admin-coupon" data-code={c.code} data-state={c.state}>
                  <td>
                    <span className="font-mono font-medium">{c.code}</span>
                    <span className="block text-xs text-muted-foreground">{c.store.name}</span>
                  </td>
                  <td>
                    {c.kind === "percent" ? `${c.percentOff}%` : c.amountOff ? money(c.amountOff, locale) : ""}
                    <span className="block text-xs text-muted-foreground">{t("coupon.minSpend", { amount: money(c.minSpend, locale) })}</span>
                  </td>
                  <td className="text-xs">
                    {formatDateTime(c.startsAt, locale, false)} – {formatDateTime(c.endsAt, locale, false)}
                  </td>
                  <td className="tabular-nums">
                    {c.usedCount}
                    {c.usageLimit !== null ? ` / ${c.usageLimit}` : ""}
                  </td>
                  <td>
                    <StatusPill status={PILL[c.state]} label={t(`coupon.${c.state}`)} />
                    {c.disabledReason ? <span className="mt-1 block text-xs text-destructive">{c.disabledReason}</span> : null}
                  </td>
                  <td className="text-right">
                    {c.state !== "disabled" && c.state !== "expired" ? (
                      <AdminAction
                        path={`/api/admin/coupons/${c.id}/disable`}
                        label={t("coupon.disable")}
                        done={t("coupon.disabledDone")}
                        testId="coupon-disable"
                        dialog={{ title: t("coupon.disableTitle", { code: c.code }), body: t("coupon.disableBody"), confirm: t("coupon.disable"), reason: true }}
                      />
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager pathname="/admin/coupons" keep={{ state, q }} page={list.page} pageCount={list.pageCount} total={list.total} />
    </>
  );
}
