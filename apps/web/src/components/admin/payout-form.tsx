"use client";

import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/auth/form-parts";
import { primaryButton, secondaryButton, textareaClass } from "@/components/seller/ui";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRouter } from "@/i18n/navigation";
import { money } from "@/lib/catalog";
import { apiSend } from "@/lib/client-api";
import { useHydrated } from "@/lib/use-hydrated";
import { adminErrorKey } from "./admin-action";

const inputClass = "h-10 rounded-lg border bg-background px-2.5 text-sm";

/** Record a transfer made outside the system (ADR-047). Amount typed in baht, sent in satang. */
export function PayoutForm({ storeId, storeName, available }: { storeId: string; storeName: string; available: number }) {
  const t = useTranslations("Admin");
  const locale = useLocale();
  const router = useRouter();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const amount = Math.round(Number(form.get("amount")) * 100);
    const reference = String(form.get("reference") ?? "").trim();
    const note = String(form.get("note") ?? "").trim();
    if (!Number.isInteger(amount) || amount < 1) return void setError(t("payout.amountInvalid"));
    if (amount > available) return void setError(t("errors.insufficient_available"));
    if (!reference) return void setError(t("payout.referenceRequired"));
    setBusy(true);
    const { error } = await apiSend("POST", `/api/admin/stores/${storeId}/payouts`, { amount, reference, ...(note ? { note } : {}) });
    setBusy(false);
    if (error) return void setError(t(`errors.${adminErrorKey(error.code)}`));
    setOpen(false);
    toast.success(t("payout.done", { amount: money({ amount, currency: "THB" }, locale), name: storeName }));
    router.refresh();
  }

  return (
    <>
      <button type="button" className={primaryButton} disabled={!hydrated || available <= 0} onClick={() => (setError(null), setOpen(true))} data-testid="payout-open">
        {t("payout.record")}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{t("payout.title", { name: storeName })}</DialogTitle>
              <DialogDescription>{t("payout.body", { available: money({ amount: available, currency: "THB" }, locale) })}</DialogDescription>
            </DialogHeader>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium">{t("payout.amount")}</span>
              <input name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" max={available / 100} required className={inputClass} data-testid="payout-amount" />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium">{t("payout.reference")}</span>
              <input name="reference" required maxLength={100} className={inputClass} data-testid="payout-reference" />
              <span className="text-xs text-muted-foreground">{t("payout.referenceHint")}</span>
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium">{t("payout.note")}</span>
              <textarea name="note" maxLength={500} className={textareaClass} />
            </label>
            <FormError message={error} />
            <DialogFooter>
              <button type="button" className={secondaryButton} onClick={() => setOpen(false)}>
                {t("cancel")}
              </button>
              <button type="submit" className={primaryButton} disabled={busy} data-testid="payout-confirm">
                {t("payout.confirm")}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
