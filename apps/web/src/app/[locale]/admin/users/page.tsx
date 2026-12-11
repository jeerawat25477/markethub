import { getLocale, getTranslations } from "next-intl/server";
import type { AdminUserList, UserRole } from "@repo/contracts";
import { Empty, FilterTabs, PageTitle, Pager, SearchForm, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { oneOf, qs, str } from "@/lib/admin";
import { adminMetadata } from "@/lib/admin-meta";
import { formatDateTime } from "@/lib/orders";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

const ROLES: UserRole[] = ["customer", "seller", "admin"];
export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/users">) => adminMetadata(params, "navUsers");

export default async function AdminUsersPage({ searchParams }: PageProps<"/[locale]/admin/users">) {
  await requireMe("/admin/users");
  const sp = await searchParams;
  const role = oneOf(sp.role, ROLES);
  const banned = oneOf(sp.banned, ["1"] as const);
  const q = str(sp.q);
  const list = await sellerGet<AdminUserList>(`/api/admin/users?${qs({ role, banned, q, page: pageParam(sp.page) })}`);
  if (!list) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();

  return (
    <>
      <PageTitle>{t("navUsers")}</PageTitle>
      <FilterTabs
        pathname="/admin/users"
        param="role"
        value={role}
        keep={{ q, banned }}
        options={[{ value: undefined, label: t("all") }, ...ROLES.map((r) => ({ value: r, label: t(`roles.${r}`) }))]}
      />
      <FilterTabs pathname="/admin/users" param="banned" value={banned} keep={{ q, role }} options={[{ value: undefined, label: t("users.anyState") }, { value: "1", label: t("users.bannedOnly") }]} />
      <SearchForm defaultValue={q} keep={{ role, banned }} placeholder={t("users.search")} />
      {list.items.length === 0 ? (
        <Empty>{t("empty")}</Empty>
      ) : (
        <div className={tableWrap}>
          <table className={tableClass}>
            <thead>
              <tr>
                <th>{t("users.name")}</th>
                <th>{t("users.role")}</th>
                <th>{t("users.store")}</th>
                <th>{t("users.joined")}</th>
                <th>{t("status.label")}</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((u) => (
                <tr key={u.id} data-testid="admin-user" data-email={u.email}>
                  <td>
                    <Link href={`/admin/users/${u.id}`} className="font-medium hover:underline">
                      {u.name}
                    </Link>
                    <span className="block text-xs text-muted-foreground">{u.email}</span>
                  </td>
                  <td>{t(`roles.${u.role}`)}</td>
                  <td>{u.store?.name ?? "—"}</td>
                  <td>{formatDateTime(u.createdAt, locale, false)}</td>
                  <td>{u.banned ? <StatusPill status="rejected" label={t("users.banned")} /> : u.emailVerified ? null : <StatusPill status="pending" label={t("users.unverified")} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager pathname="/admin/users" keep={{ role, banned, q }} page={list.page} pageCount={list.pageCount} total={list.total} />
    </>
  );
}
