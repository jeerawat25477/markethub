import { getLocale, getTranslations } from "next-intl/server";
import type { AdminMovementList, AdminReservationList } from "@repo/contracts";
import { Empty, FilterTabs, PageTitle, Pager, SearchForm, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Link } from "@/i18n/navigation";
import { oneOf, qs, str } from "@/lib/admin";
import { adminMetadata } from "@/lib/admin-meta";
import { formatDateTime } from "@/lib/orders";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

const REASONS = ["initial", "reserve", "release", "sale", "adjust", "import", "cancel", "return"] as const;
const RES = ["active", "committed", "released"] as const;
const signed = (n: number) => (n > 0 ? `+${n}` : n === 0 ? "0" : String(n));
export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/inventory">) => adminMetadata(params, "navInventory");

export default async function AdminInventoryPage({ searchParams }: PageProps<"/[locale]/admin/inventory">) {
  await requireMe("/admin/inventory");
  const sp = await searchParams;
  const view = oneOf(sp.view, ["reservations"] as const);
  const page = pageParam(sp.page);
  const t = await getTranslations("Admin");
  const locale = await getLocale();
  const tabs = <FilterTabs pathname="/admin/inventory" param="view" value={view} options={[{ value: undefined, label: t("inventory.movements") }, { value: "reservations", label: t("inventory.reservations") }]} />;

  if (view === "reservations") {
    const status = oneOf(sp.status, RES) ?? "active";
    const list = await sellerGet<AdminReservationList>(`/api/admin/inventory/reservations?${qs({ status, page })}`);
    if (!list) return <NoAccess kind="admin" />;
    return (
      <>
        <PageTitle>{t("navInventory")}</PageTitle>
        {tabs}
        <FilterTabs pathname="/admin/inventory" param="status" value={status} keep={{ view }} options={RES.map((s) => ({ value: s, label: t(`inventory.res.${s}`) }))} />
        {list.items.length === 0 ? (
          <Empty>{t("empty")}</Empty>
        ) : (
          <div className={tableWrap}>
            <table className={tableClass}>
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>{t("orders.number")}</th>
                  <th className="text-right">{t("inventory.quantity")}</th>
                  <th>{t("inventory.expires")}</th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <span className="font-mono text-xs">{r.sku}</span>
                      <span className="block">{r.title}</span>
                    </td>
                    <td>
                      <Link href={`/admin/orders/${r.order.id}`} className="hover:underline">
                        {r.order.number}
                      </Link>
                    </td>
                    <td className="text-right tabular-nums">{r.quantity}</td>
                    <td>{formatDateTime(r.expiresAt, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager pathname="/admin/inventory" keep={{ view, status }} page={list.page} pageCount={list.pageCount} total={list.total} />
      </>
    );
  }

  const reason = oneOf(sp.reason, REASONS);
  const q = str(sp.q);
  const list = await sellerGet<AdminMovementList>(`/api/admin/inventory/movements?${qs({ reason, q, page })}`);
  if (!list) return <NoAccess kind="admin" />;
  return (
    <>
      <PageTitle>{t("navInventory")}</PageTitle>
      {tabs}
      <FilterTabs pathname="/admin/inventory" param="reason" value={reason} keep={{ q }} options={[{ value: undefined, label: t("all") }, ...REASONS.map((r) => ({ value: r, label: t(`inventory.reason.${r}`) }))]} />
      <SearchForm defaultValue={q} keep={{ reason }} placeholder={t("inventory.search")} />
      {list.items.length === 0 ? (
        <Empty>{t("empty")}</Empty>
      ) : (
        <div className={tableWrap}>
          <table className={tableClass}>
            <thead>
              <tr>
                <th>{t("date")}</th>
                <th>SKU</th>
                <th>{t("inventory.why")}</th>
                <th className="text-right">{t("inventory.onHand")}</th>
                <th className="text-right">{t("inventory.reserved")}</th>
                <th>{t("orders.number")}</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((m) => (
                <tr key={m.id} data-testid="admin-movement" data-reason={m.reason}>
                  <td>{formatDateTime(m.createdAt, locale)}</td>
                  <td>
                    <span className="font-mono text-xs">{m.sku}</span>
                    <span className="block">
                      {m.title} <span className="text-muted-foreground">· {m.store}</span>
                    </span>
                  </td>
                  <td>
                    {t(`inventory.reason.${m.reason}` as never)}
                    {m.note ? <span className="block text-xs text-muted-foreground">{m.note}</span> : null}
                  </td>
                  <td className="text-right tabular-nums">{signed(m.deltaOnHand)}</td>
                  <td className="text-right tabular-nums">{signed(m.deltaReserved)}</td>
                  <td>
                    {m.order ? (
                      <Link href={`/admin/orders/${m.order.id}`} className="hover:underline">
                        {m.order.number}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager pathname="/admin/inventory" keep={{ reason, q }} page={list.page} pageCount={list.pageCount} total={list.total} />
    </>
  );
}
