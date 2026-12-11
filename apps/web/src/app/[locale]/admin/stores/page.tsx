import { getLocale, getTranslations } from "next-intl/server";
import type { AdminStoreList } from "@repo/contracts";
import { Empty, FilterTabs, PageTitle, Pager, SearchForm, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { oneOf, qs, str } from "@/lib/admin";
import { adminMetadata } from "@/lib/admin-meta";
import { money } from "@/lib/catalog";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

const STATUSES = ["active", "suspended"] as const;
export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/stores">) => adminMetadata(params, "navStores");

export default async function AdminStoresPage({ searchParams }: PageProps<"/[locale]/admin/stores">) {
  await requireMe("/admin/stores");
  const sp = await searchParams;
  const status = oneOf(sp.status, STATUSES);
  const q = str(sp.q);
  const list = await sellerGet<AdminStoreList>(`/api/admin/stores?${qs({ status, q, page: pageParam(sp.page) })}`);
  if (!list) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();

  return (
    <>
      <PageTitle>{t("navStores")}</PageTitle>
      <FilterTabs pathname="/admin/stores" param="status" value={status} keep={{ q }} options={[{ value: undefined, label: t("all") }, ...STATUSES.map((s) => ({ value: s, label: t(`stores.status.${s}`) }))]} />
      <SearchForm defaultValue={q} keep={{ status }} placeholder={t("stores.search")} />
      {list.items.length === 0 ? (
        <Empty>{t("empty")}</Empty>
      ) : (
        <div className={tableWrap}>
          <table className={tableClass}>
            <thead>
              <tr>
                <th>{t("stores.name")}</th>
                <th>{t("stores.owner")}</th>
                <th className="text-right">{t("stores.activeProducts")}</th>
                <th className="text-right">{t("stores.sales")}</th>
                <th className="text-right">{t("stores.available")}</th>
                <th>{t("status.label")}</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((s) => (
                <tr key={s.id} data-testid="admin-store" data-slug={s.slug}>
                  <td>
                    <Link href={`/admin/stores/${s.id}`} className="font-medium hover:underline">
                      {s.name}
                    </Link>
                    <span className="block text-xs text-muted-foreground">/{s.slug}</span>
                  </td>
                  <td>{s.owner ? `${s.owner.name} · ${s.owner.email}` : "—"}</td>
                  <td className="text-right tabular-nums">{s.activeProducts}</td>
                  <td className="text-right tabular-nums">{money(s.sales, locale)}</td>
                  <td className="text-right tabular-nums">{money(s.available, locale)}</td>
                  <td>
                    <StatusPill status={s.status === "suspended" ? "rejected" : "active"} label={t(`stores.status.${s.status}`)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager pathname="/admin/stores" keep={{ status, q }} page={list.page} pageCount={list.pageCount} total={list.total} />
    </>
  );
}
