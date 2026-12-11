import { getTranslations } from "next-intl/server";
import type { RoleMatrix } from "@repo/contracts";
import { PageTitle, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { adminMetadata } from "@/lib/admin-meta";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/roles">) => adminMetadata(params, "navRoles");

/** What each fixed role may do (packages/auth/src/permissions.ts). Roles are changed per user. */
export default async function AdminRolesPage() {
  await requireMe("/admin/roles");
  const m = await sellerGet<RoleMatrix>("/api/admin/roles");
  if (!m) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  return (
    <>
      <PageTitle>{t("navRoles")}</PageTitle>
      <p className="text-sm text-muted-foreground">{t("rolesNote")}</p>
      <div className={tableWrap}>
        <table className={tableClass} data-testid="role-matrix">
          <thead>
            <tr>
              <th>{t("permission")}</th>
              {m.roles.map((r) => (
                <th key={r.role} className="text-center">
                  {t(`roles.${r.role}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {m.permissions.map((p) => (
              <tr key={p}>
                <td>
                  {t(`perm.${p.replaceAll(":", "_")}` as never)}
                  <span className="block font-mono text-xs text-muted-foreground">{p}</span>
                </td>
                {m.roles.map((r) => (
                  <td key={r.role} className="text-center">
                    {r.permissions.includes(p) ? <span aria-label={t("yes")}>✓</span> : <span aria-label={t("no")} className="text-muted-foreground">–</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
