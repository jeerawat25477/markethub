import { getLocale, getTranslations } from "next-intl/server";
import type { AuditList } from "@repo/contracts";
import { AuditListView } from "@/components/admin/audit-list";
import { Empty, FilterTabs, PageTitle } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Panel } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { oneOf, query, qs, str } from "@/lib/admin";
import { adminMetadata } from "@/lib/admin-meta";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

const GROUPS = ["product.", "store.", "user.", "payout.", "review.", "return.", "order.", "queue.", "seller_application."] as const;
export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/audit">) => adminMetadata(params, "navAudit");

export default async function AdminAuditPage({ searchParams }: PageProps<"/[locale]/admin/audit">) {
  await requireMe("/admin/audit");
  const sp = await searchParams;
  const action = oneOf(sp.action, GROUPS) ?? (str(sp.action) || undefined);
  const entityId = str(sp.entityId) || undefined;
  const actor = str(sp.actor) || undefined;
  const cursor = str(sp.cursor) || undefined;
  const list = await sellerGet<AuditList>(`/api/admin/audit-logs?${qs({ action, entityId, actor, cursor })}`);
  if (!list) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();

  return (
    <>
      <PageTitle>{t("navAudit")}</PageTitle>
      <FilterTabs
        pathname="/admin/audit"
        param="action"
        value={action}
        keep={{ entityId, actor }}
        options={[{ value: undefined, label: t("all") }, ...GROUPS.map((g) => ({ value: g, label: t(`audit.group.${g.slice(0, -1)}` as never) }))]}
      />
      {entityId || actor ? (
        <p className="text-sm">
          {t("audit.filtered", { id: entityId ?? actor ?? "" })}{" "}
          <Link href={{ pathname: "/admin/audit", query: query({ action }) }} className="underline underline-offset-4">
            {t("audit.clear")}
          </Link>
        </p>
      ) : null}
      {list.items.length === 0 ? (
        <Empty>{t("empty")}</Empty>
      ) : (
        <Panel>
          <AuditListView items={list.items} locale={locale} />
        </Panel>
      )}
      <nav className="flex justify-between text-sm" aria-label={t("pagination")}>
        {cursor ? <Link href={{ pathname: "/admin/audit", query: query({ action, entityId, actor }) }}>{t("audit.newest")}</Link> : <span />}
        {list.nextCursor ? (
          <Link href={{ pathname: "/admin/audit", query: query({ action, entityId, actor, cursor: list.nextCursor }) }} data-testid="audit-older">
            {t("audit.older")}
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </>
  );
}
