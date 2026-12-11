import { getLocale, getTranslations } from "next-intl/server";
import type { AdminShippingList, PlatformSettings } from "@repo/contracts";
import { AdminForm } from "@/components/admin/admin-form";
import { Facts, PageTitle, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Panel, StatusPill } from "@/components/seller/ui";
import { adminMetadata } from "@/lib/admin-meta";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/settings">) => adminMetadata(params, "navSettings");

const pct = (bps: number) => `${(bps / 100).toFixed(2).replace(/\.?0+$/, "")}%`;

export default async function AdminSettingsPage() {
  await requireMe("/admin/settings");
  const [settings, shipping] = await Promise.all([sellerGet<PlatformSettings>("/api/admin/settings"), sellerGet<AdminShippingList>("/api/admin/shipping-methods")]);
  if (!settings || !shipping) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();

  return (
    <>
      <PageTitle>{t("navSettings")}</PageTitle>
      <Panel
        title={t("settings.fees")}
        action={
          <AdminForm
            path="/api/admin/settings"
            method="PUT"
            label={t("edit")}
            title={t("settings.commissionTitle")}
            description={t("settings.commissionBody")}
            submit={t("save")}
            done={t("saved")}
            testId="commission-edit"
            fields={[{ name: "commissionBps", label: t("settings.commissionBps"), type: "number", required: true, min: 0, max: 5000, defaultValue: settings.commissionBps, hint: t("settings.bpsHint") }]}
          />
        }
      >
        <Facts
          rows={[
            [t("settings.commission"), <span key="c" data-testid="commission-rate">{pct(settings.commissionBps)}</span>],
            [t("settings.vat"), `${pct(settings.vatRateBps)} · ${t("settings.vatNote")}`],
            [t("settings.updated"), settings.updatedAt ? `${formatDateTime(settings.updatedAt, locale)}${settings.updatedBy ? ` · ${settings.updatedBy}` : ""}` : t("settings.fromEnv")],
          ]}
        />
        <p className="mt-2 text-xs text-muted-foreground">{t("settings.commissionNote")}</p>
      </Panel>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{t("settings.shipping")}</h2>
        <p className="text-sm text-muted-foreground">{t("settings.shippingNote")}</p>
        <div className={tableWrap}>
          <table className={tableClass}>
            <thead>
              <tr>
                <th>{t("name")}</th>
                <th className="text-right">{t("settings.fee")}</th>
                <th className="text-right">{t("settings.freeFrom")}</th>
                <th>{t("settings.eta")}</th>
                <th>{t("status.label")}</th>
                <th>
                  <span className="sr-only">{t("actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shipping.items.map((m) => (
                <tr key={m.id} data-testid="shipping-method" data-code={m.code}>
                  <td>
                    <span className="font-medium">{locale === "th" ? m.nameTh : m.nameEn}</span>
                    <span className="block text-xs text-muted-foreground">
                      {m.code}
                      {m.storeOverrides ? ` · ${t("settings.overrides", { count: m.storeOverrides })}` : ""}
                    </span>
                  </td>
                  <td className="text-right tabular-nums" data-testid="shipping-fee">{money(m.fee, locale)}</td>
                  <td className="text-right tabular-nums">{m.freeThreshold ? money(m.freeThreshold, locale) : "—"}</td>
                  <td>{t("settings.days", { min: m.etaDaysMin, max: m.etaDaysMax })}</td>
                  <td>
                    <StatusPill status={m.isActive ? "active" : "archived"} label={t(m.isActive ? "settings.on" : "settings.off")} />
                  </td>
                  <td className="text-right">
                    <AdminForm
                      path={`/api/admin/shipping-methods/${m.id}`}
                      method="PATCH"
                      label={t("edit")}
                      title={t("settings.shippingTitle", { name: locale === "th" ? m.nameTh : m.nameEn })}
                      submit={t("save")}
                      done={t("saved")}
                      testId="shipping-edit"
                      fields={[
                        { name: "nameTh", label: t("nameTh"), type: "text", required: true, maxLength: 60, defaultValue: m.nameTh },
                        { name: "nameEn", label: t("nameEn"), type: "text", required: true, maxLength: 60, defaultValue: m.nameEn },
                        { name: "feeAmount", label: t("settings.fee"), type: "baht", required: true, min: 0, defaultValue: m.fee.amount },
                        { name: "freeThresholdAmount", label: t("settings.freeFrom"), type: "baht", min: 0, nullable: true, defaultValue: m.freeThreshold?.amount ?? null, hint: t("settings.freeHint") },
                        { name: "etaDaysMin", label: t("settings.etaMin"), type: "number", required: true, min: 0, max: 60, defaultValue: m.etaDaysMin },
                        { name: "etaDaysMax", label: t("settings.etaMax"), type: "number", required: true, min: 0, max: 60, defaultValue: m.etaDaysMax },
                        { name: "isActive", label: t("settings.on"), type: "checkbox", defaultValue: m.isActive },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
