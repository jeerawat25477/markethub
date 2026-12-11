import { getLocale, getTranslations } from "next-intl/server";
import type { AdminStoreDetail } from "@repo/contracts";
import { AdminAction } from "@/components/admin/admin-action";
import { PayoutForm } from "@/components/admin/payout-form";
import { Facts, PageTitle, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Panel, StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { adminMetadata } from "@/lib/admin-meta";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";
import { cn } from "@/lib/utils";

export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/stores/[id]">) => adminMetadata(params, "navStores");

export default async function AdminStorePage({ params }: PageProps<"/[locale]/admin/stores/[id]">) {
  const { id } = await params;
  await requireMe(`/admin/stores/${id}`);
  const s = await sellerGet<AdminStoreDetail>(`/api/admin/stores/${id}`);
  if (!s) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();

  return (
    <>
      <Link href="/admin/stores" className="text-sm text-muted-foreground hover:underline">
        ← {t("navStores")}
      </Link>
      <PageTitle
        action={
          s.status === "active" ? (
            <AdminAction
              path={`/api/admin/stores/${s.id}/suspend`}
              label={t("stores.suspend")}
              done={t("stores.suspended")}
              variant="secondary"
              testId="store-suspend"
              dialog={{ title: t("stores.suspendTitle", { name: s.name }), body: t("stores.suspendBody"), confirm: t("stores.confirmSuspend"), reason: true }}
            />
          ) : (
            <AdminAction
              path={`/api/admin/stores/${s.id}/reinstate`}
              label={t("stores.reinstate")}
              done={t("stores.reinstated")}
              variant="primary"
              testId="store-reinstate"
              dialog={{ title: t("stores.reinstateTitle", { name: s.name }), body: t("stores.reinstateBody"), confirm: t("stores.reinstate") }}
            />
          )
        }
      >
        {s.name}
      </PageTitle>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span data-testid="store-status">
          <StatusPill status={s.status === "suspended" ? "rejected" : "active"} label={t(`stores.status.${s.status}`)} />
        </span>
        <span className="text-muted-foreground">/{s.slug}</span>
      </div>
      {s.status === "suspended" ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm" data-testid="store-suspended-reason">
          {t("stores.suspendedSince", { date: s.suspendedAt ? formatDateTime(s.suspendedAt, locale) : "—", reason: s.suspendedReason ?? "" })}
        </p>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={t("stores.about")}>
          <Facts
            rows={[
              [t("stores.owner"), s.owner ? `${s.owner.name} · ${s.owner.email}` : "—"],
              [t("stores.members"), s.members.map((m) => `${m.name} (${m.role})`).join(", ") || "—"],
              [t("stores.activeProducts"), s.activeProducts],
              [t("stores.paidOrders"), s.counts.orders],
              [t("stores.openReturns"), s.counts.openReturns],
              [t("stores.toReview"), s.counts.productsToReview],
              [t("stores.since"), formatDateTime(s.createdAt, locale, false)],
            ]}
          />
        </Panel>
        <Panel title={t("stores.money")} action={<PayoutForm storeId={s.id} storeName={s.name} available={s.available.amount} />}>
          <p className="mb-3 text-xs text-muted-foreground">{t("payout.noTransfer")}</p>
          <Facts
            rows={[
              [t("stores.sales"), money(s.sales, locale)],
              [t("stores.pending"), money(s.pending, locale)],
              [
                t("stores.available"),
                <span key="a" className={cn("font-semibold", s.available.amount < 0 && "text-deal")} data-testid="store-available">
                  {money(s.available, locale)}
                </span>,
              ],
            ]}
          />
        </Panel>
      </div>
      <Panel title={t("payout.history")}>
        {s.payouts.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("payout.none")}</p>
        ) : (
          <div className={tableWrap}>
            <table className={tableClass}>
              <thead>
                <tr>
                  <th>{t("date")}</th>
                  <th className="text-right">{t("payout.amount")}</th>
                  <th>{t("payout.reference")}</th>
                  <th>{t("payout.by")}</th>
                </tr>
              </thead>
              <tbody>
                {s.payouts.map((p) => (
                  <tr key={p.id} data-testid="payout-row">
                    <td>{formatDateTime(p.createdAt, locale)}</td>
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
      </Panel>
    </>
  );
}
