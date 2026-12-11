"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { MAX_REPORT_DAYS } from "@repo/contracts";
import { FormError } from "@/components/auth/form-parts";
import { primaryButton, selectClass } from "@/components/seller/ui";

/** Finance reports need finance:manage and live under /reports/finance/ (Phase 7B). */
const KINDS = [
  { kind: "orders", path: "/api/admin/reports/orders" },
  { kind: "payments", path: "/api/admin/reports/finance/payments" },
  { kind: "refunds", path: "/api/admin/reports/finance/refunds" },
  { kind: "store-balances", path: "/api/admin/reports/finance/store-balances" },
  { kind: "inventory-movements", path: "/api/admin/reports/inventory-movements" },
  { kind: "audit", path: "/api/admin/reports/audit" },
] as const;

const inputClass = "h-10 rounded-lg border bg-background px-2.5 text-sm";

/** Pick a report and a Bangkok date range; the browser downloads the CSV straight from the API. */
export function ReportForm({ today, monthStart }: { today: string; monthStart: string }) {
  const t = useTranslations("Admin");
  const [kind, setKind] = useState<(typeof KINDS)[number]["kind"]>("orders");
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  const error = !from || !to ? t("errors.bad_date") : days < 1 ? t("errors.bad_range") : days > MAX_REPORT_DAYS ? t("errors.range_too_long") : null;
  const href = `${KINDS.find((k) => k.kind === kind)!.path}?${new URLSearchParams({ from, to })}`;

  return (
    <div className="max-w-xl space-y-4 rounded-lg border bg-surface p-4 text-sm">
      <label className="flex flex-col gap-1.5">
        <span className="font-medium">{t("report.kind")}</span>
        <select className={selectClass} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} data-testid="report-kind">
          {KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {t(`report.kinds.${k.kind}`)}
            </option>
          ))}
        </select>
        <span className="text-xs text-muted-foreground">{t(`report.about.${kind}`)}</span>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="font-medium">{t("report.from")}</span>
          <input type="date" className={inputClass} value={from} max={to} onChange={(e) => setFrom(e.target.value)} data-testid="report-from" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="font-medium">{t("report.to")}</span>
          <input type="date" className={inputClass} value={to} min={from} onChange={(e) => setTo(e.target.value)} data-testid="report-to" />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">{t("report.note", { days: MAX_REPORT_DAYS })}</p>
      <FormError message={error} />
      {error ? (
        <button type="button" className={primaryButton} disabled>
          {t("report.download")}
        </button>
      ) : (
        <a href={href} className={primaryButton} download data-testid="report-download">
          {t("report.download")}
        </a>
      )}
    </div>
  );
}
