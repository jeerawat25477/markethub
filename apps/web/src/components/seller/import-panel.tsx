"use client";

import { IMPORT_COLUMNS, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, type ImportDto, type ImportList } from "@repo/contracts";
import { Download, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { apiSend } from "@/lib/client-api";
import { formatDateTime } from "@/lib/orders";
import { uploadFile } from "@/lib/upload";
import { useHydrated } from "@/lib/use-hydrated";
import { errorKey } from "./error-text";
import { Panel, primaryButton, smallButton, StatusPill } from "./ui";

/** Upload a CSV, then watch the import finish; each run shows its counts and errors. */
export function ImportPanel({ initial }: { initial: ImportList }) {
  const t = useTranslations("Seller");
  const te = useTranslations("Seller.errors");
  const locale = useLocale();
  const hydrated = useHydrated();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState(initial.items);
  const [busy, setBusy] = useState(false);
  const running = items.some((i) => i.status === "queued" || i.status === "processing");

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(async () => {
      const { data } = await apiSend<ImportList>("GET", "/api/seller/imports");
      if (data) setItems(data.items);
    }, 2000);
    return () => clearInterval(timer);
  }, [running]);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) return void toast.error(te("too_large"));
    setBusy(true);
    const up = await uploadFile("import_csv", file);
    if ("error" in up) {
      setBusy(false);
      return void toast.error(te(errorKey(up.error)));
    }
    const { data, error } = await apiSend<ImportDto>("POST", "/api/seller/imports", { key: up.key, fileName: file.name.slice(0, 200) });
    setBusy(false);
    if (error) return void toast.error(te(errorKey(error.code)));
    setItems([data, ...items]);
    toast.success(t("importQueued"));
  }

  return (
    <div className="space-y-6">
      <Panel title={t("importsTitle")}>
        <div className="space-y-3 text-sm">
          <p>{t("importLead", { max: MAX_IMPORT_ROWS })}</p>
          <p className="rounded-md bg-muted px-3 py-2 font-mono text-xs break-words">{IMPORT_COLUMNS.join(",")}</p>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>{t("importRuleHandle")}</li>
            <li>{t("importRuleCategory")}</li>
            <li>{t("importRulePrice")}</li>
            <li>{t("importRuleStock")}</li>
          </ul>
          <div className="flex flex-wrap gap-2">
            <input ref={input} type="file" accept=".csv,text/csv" className="sr-only" onChange={onFile} data-testid="import-input" aria-label={t("uploadCsv")} tabIndex={-1} />
            <button type="button" className={primaryButton} disabled={busy || !hydrated} onClick={() => input.current?.click()}>
              <Upload className="size-4" aria-hidden /> {busy ? t("uploading") : t("uploadCsv")}
            </button>
            <a href="/api/seller/imports/template.csv" className={`${smallButton} h-10 rounded-full px-4`} download>
              <Download className="size-4" aria-hidden /> {t("downloadTemplate")}
            </a>
          </div>
        </div>
      </Panel>
      <Panel title={t("importHistory")}>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noImports")}</p>
        ) : (
          <ul className="divide-y text-sm">
            {items.map((i) => (
              <li key={i.id} className="space-y-1 py-3" data-testid="import-row" data-status={i.status}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium break-all">{i.fileName}</span>
                  <StatusPill status={i.status} label={t(`importStatus.${i.status}`)} />
                </div>
                <p className="text-xs text-muted-foreground">{formatDateTime(i.createdAt, locale)}</p>
                {i.status === "completed" ? (
                  <p data-testid="import-summary">{t("importSummary", { total: i.totalRows, created: i.createdCount, updated: i.updatedCount, errors: i.errorCount })}</p>
                ) : null}
                {i.status === "failed" ? <p className="text-destructive">{t(`importFailure.${(i.failureReason ?? "").split(":")[0] || "generic"}`, { detail: (i.failureReason ?? "").split(":")[1] ?? "" })}</p> : null}
                {i.errorCount > 0 ? (
                  <details className="rounded-md border px-3 py-2">
                    <summary className="cursor-pointer">{t("showErrors", { count: i.errorCount })}</summary>
                    <ul className="mt-2 space-y-0.5 text-xs" data-testid="import-errors">
                      {i.errors.map((err, n) => (
                        <li key={n}>
                          {t("errorLine", { row: err.row, column: err.column ?? "-" })} {err.message}
                        </li>
                      ))}
                    </ul>
                    <a href={`/api/seller/imports/${i.id}/errors.csv`} className="mt-2 inline-block text-xs underline underline-offset-4" download data-testid="errors-csv">
                      {t("downloadErrors")}
                    </a>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
