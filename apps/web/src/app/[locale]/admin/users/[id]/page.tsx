import { getLocale, getTranslations } from "next-intl/server";
import type { AdminUserDetail } from "@repo/contracts";
import { AdminAction } from "@/components/admin/admin-action";
import { RoleForm } from "@/components/admin/role-form";
import { Facts, PageTitle } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Panel, StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { adminMetadata } from "@/lib/admin-meta";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/users/[id]">) => adminMetadata(params, "navUsers");

export default async function AdminUserPage({ params }: PageProps<"/[locale]/admin/users/[id]">) {
  const { id } = await params;
  const me = await requireMe(`/admin/users/${id}`);
  const u = await sellerGet<AdminUserDetail>(`/api/admin/users/${encodeURIComponent(id)}`);
  if (!u) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const tOrders = await getTranslations("Orders");
  const locale = await getLocale();
  const self = me.user.id === u.id;

  return (
    <>
      <Link href="/admin/users" className="text-sm text-muted-foreground hover:underline">
        ← {t("navUsers")}
      </Link>
      <PageTitle
        action={
          self ? null : u.banned ? (
            <AdminAction path={`/api/admin/users/${u.id}/unban`} label={t("users.unban")} done={t("users.unbanned")} variant="secondary" testId="user-unban" />
          ) : (
            <AdminAction
              path={`/api/admin/users/${u.id}/ban`}
              label={t("users.ban")}
              done={t("users.bannedDone")}
              variant="secondary"
              testId="user-ban"
              dialog={{ title: t("users.banTitle", { name: u.name }), body: t("users.banBody"), confirm: t("users.ban"), reason: true }}
            />
          )
        }
      >
        {u.name}
      </PageTitle>
      {u.banned ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm" data-testid="user-banned">
          <StatusPill status="rejected" label={t("users.banned")} /> {u.banReason}
        </p>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <Facts
            rows={[
              [t("users.email"), u.email],
              [t("users.verified"), u.emailVerified ? t("yes") : t("no")],
              [t("users.store"), u.store ? <Link key="s" href={`/admin/stores/${u.store.id}`} className="underline underline-offset-4">{u.store.name}</Link> : "—"],
              [t("users.sessions"), u.sessions],
              [t("users.joined"), formatDateTime(u.createdAt, locale)],
            ]}
          />
        </Panel>
        <Panel title={t("users.role")}>
          {self ? <p className="text-sm text-muted-foreground">{t("users.selfNote")}</p> : <RoleForm userId={u.id} role={u.role} />}
          <p className="mt-3 text-xs text-muted-foreground">
            <Link href="/admin/roles" className="underline underline-offset-4">
              {t("users.whatRolesDo")}
            </Link>
          </p>
        </Panel>
      </div>
      <Panel title={t("users.recentOrders")}>
        {u.orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="divide-y text-sm">
            {u.orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link href={`/admin/orders/${o.id}`} className="font-medium hover:underline">
                  {o.number}
                </Link>
                <span className="text-muted-foreground">{formatDateTime(o.createdAt, locale)}</span>
                <span>{tOrders(`status.${o.status}`)}</span>
                <span className="tabular-nums">{money(o.total, locale)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
