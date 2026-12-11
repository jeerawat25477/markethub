import { getLocale, getTranslations } from "next-intl/server";
import type { AdminOrderDetail } from "@repo/contracts";
import { AuditListView } from "@/components/admin/audit-list";
import { Facts, PageTitle } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Panel } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { adminMetadata } from "@/lib/admin-meta";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/orders/[id]">) => adminMetadata(params, "navOrders");

export default async function AdminOrderPage({ params }: PageProps<"/[locale]/admin/orders/[id]">) {
  const { id } = await params;
  await requireMe(`/admin/orders/${id}`);
  const o = await sellerGet<AdminOrderDetail>(`/api/admin/orders/${id}`);
  if (!o) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const to = await getTranslations("Orders");
  const locale = await getLocale();
  const m = (a: { amount: number; currency: "THB" }) => money(a, locale);

  return (
    <>
      <Link href="/admin/orders" className="text-sm text-muted-foreground hover:underline">
        ← {t("navOrders")}
      </Link>
      <PageTitle>{o.number}</PageTitle>
      <p className="text-sm text-muted-foreground">{t("orders.readOnly")}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <Facts
            rows={[
              [t("status.label"), <span key="s" data-testid="order-status">{to(`status.${o.status}`)}</span>],
              [t("orders.customer"), <Link key="c" href={`/admin/users/${o.customer.id}`} className="underline underline-offset-4">{`${o.customer.name} · ${o.customer.email}`}</Link>],
              [t("orders.total"), m(o.total)],
              [t("orders.placed"), formatDateTime(o.createdAt, locale)],
              [t("orders.paidAt"), o.paidAt ? formatDateTime(o.paidAt, locale) : "—"],
              ...(o.cancelReason ? [[t("orders.cancelReason"), o.cancelReason] as [string, string]] : []),
            ]}
          />
        </Panel>
        <Panel title={t("orders.payment")}>
          {o.payment ? (
            <>
              <Facts
                rows={[
                  [t("status.label"), to(`payment.${o.payment.status}`)],
                  [t("orders.amount"), m(o.payment.amount)],
                  [t("orders.provider"), `${o.payment.provider} · ${o.payment.providerRef}`],
                ]}
              />
              <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
                {o.payment.events.map((e, i) => (
                  <li key={i}>
                    {formatDateTime(e.receivedAt, locale)} · <span className="font-mono">{e.type}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">—</p>
          )}
          {o.refunds.length ? (
            <>
              <h3 className="mt-4 mb-1 text-sm font-semibold">{t("orders.refunds")}</h3>
              <ul className="space-y-1 text-sm">
                {o.refunds.map((r) => (
                  <li key={r.id}>
                    {formatDateTime(r.createdAt, locale)} · {m(r.amount)} · {r.store ?? "—"} · <span className="text-muted-foreground">{r.reason}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </Panel>
      </div>
      {o.sellerOrders.map((so) => (
        <Panel
          key={so.id}
          title={so.store.name}
          action={<span className="text-sm">{to(`fulfillment.${so.status}`)}</span>}
        >
          <ul className="divide-y text-sm">
            {so.items.map((i, n) => (
              <li key={n} className="flex justify-between gap-3 py-1.5">
                <span>
                  {i.title} <span className="font-mono text-xs text-muted-foreground">{i.sku}</span>
                </span>
                <span className="tabular-nums">
                  {i.quantity} × {m(i.unitPrice)}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 grid gap-4 text-sm md:grid-cols-3">
            <div>
              <h3 className="font-semibold">{t("orders.storeMoney")}</h3>
              <p>
                {t("orders.total")}: {m(so.total)} · {t("orders.fee")}: {m(so.commission)}
              </p>
              <ul className="mt-1 text-xs text-muted-foreground">
                {so.ledger.map((l, n) => (
                  <li key={n} className="tabular-nums">
                    {l.type} · {l.bucket} · {m(l.amount)}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-semibold">{t("orders.shipments")}</h3>
              {so.shipments.length ? (
                so.shipments.map((s, n) => (
                  <p key={n}>
                    {s.carrier} {s.trackingNumber} · {formatDateTime(s.shippedAt, locale)}
                  </p>
                ))
              ) : (
                <p className="text-muted-foreground">—</p>
              )}
            </div>
            <div>
              <h3 className="font-semibold">{t("orders.returns")}</h3>
              {so.returns.length ? (
                so.returns.map((r) => (
                  <p key={r.id}>
                    {t(`returns.status.${r.status}`)} · {formatDateTime(r.createdAt, locale)}
                  </p>
                ))
              ) : (
                <p className="text-muted-foreground">—</p>
              )}
            </div>
          </div>
        </Panel>
      ))}
      <Panel title={t("orders.history")}>
        {o.audit.length ? <AuditListView items={o.audit} locale={locale} /> : <p className="text-sm text-muted-foreground">—</p>}
      </Panel>
    </>
  );
}
