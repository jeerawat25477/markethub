import { getLocale, getTranslations } from "next-intl/server";
import type { PayoutList } from "@repo/contracts";
import { Empty, PageTitle, Pager, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Link } from "@/i18n/navigation";
import { qs } from "@/lib/admin";
import { adminMetadata } from "@/lib/admin-meta";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/payouts">) => adminMetadata(params, "navPayouts");

export default async function AdminPayoutsPage({ searchParams }: PageProps<"/[locale]/admin/payouts">) {
  await requireMe("/admin/payouts");
  const list = await sellerGet<PayoutList>(`/api/admin/payouts?${qs({ page: pageParam((await searchParams).page) })}`);
  if (!list) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();
  return (
    <>
      <PageTitle>{t("navPayouts")}</PageTitle>
      <p className="rounded-lg border border-cta/40 bg-cta/10 p-3 text-sm" role="note">
        {t("payout.noTransfer")} {t("payout.howTo")}
      </p>
      {list.items.length === 0 ? (
        <Empty>{t("payout.none")}</Empty>
      ) : (
        <div className={tableWrap}>
          <table className={tableClass}>
            <thead>
              <tr>
                <th>{t("date")}</th>
                <th>{t("payments.store")}</th>
                <th className="text-right">{t("payout.amount")}</th>
                <th>{t("payout.reference")}</th>
                <th>{t("payout.by")}</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((p) => (
                <tr key={p.id}>
                  <td>{formatDateTime(p.createdAt, locale)}</td>
                  <td>
                    <Link href={`/admin/stores/${p.store.id}`} className="hover:underline">
                      {p.store.name}
                    </Link>
                  </td>
                  <td className="text-right tabular-nums">{money(p.amount, locale)}</td>
                  <td>
                    {p.reference}
                    {p.note ? <span className="block text-xs text-muted-foreground">{p.note}</span> : null}
                  </td>
                  <td>{p.createdBy ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager pathname="/admin/payouts" page={list.page} pageCount={list.pageCount} total={list.total} />
    </>
  );
}
