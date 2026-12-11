"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/auth/form-parts";
import { errorKey } from "@/components/seller/error-text";
import { primaryButton, secondaryButton, smallButton, textareaClass } from "@/components/seller/ui";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRouter } from "@/i18n/navigation";
import { apiSend } from "@/lib/client-api";
import { useHydrated } from "@/lib/use-hydrated";

/** Approve / reject buttons for one pending application. */
export function ApplicationActions({ id, storeName }: { id: string; storeName: string }) {
  const t = useTranslations("Admin");
  const te = useTranslations("Seller.errors");
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function approve() {
    setBusy(true);
    const { error } = await apiSend("POST", `/api/admin/seller-applications/${id}/approve`);
    setBusy(false);
    if (error) return void toast.error(te(errorKey(error.code)));
    toast.success(t("approved", { name: storeName }));
    router.refresh();
  }

  async function reject(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get("reason") ?? "").trim();
    if (reason.length < 3) return void setError(t("reasonRequired"));
    setBusy(true);
    const { error } = await apiSend("POST", `/api/admin/seller-applications/${id}/reject`, { reason });
    setBusy(false);
    if (error) return void setError(te(errorKey(error.code)));
    setRejecting(false);
    toast.success(t("rejected", { name: storeName }));
    router.refresh();
  }

  return (
    <div className="flex gap-2">
      <button type="button" className={smallButton} disabled={busy || !hydrated} onClick={approve} data-testid="approve">
        {t("approve")}
      </button>
      <button type="button" className={smallButton} disabled={busy || !hydrated} onClick={() => (setError(null), setRejecting(true))} data-testid="reject">
        {t("reject")}
      </button>
      <Dialog open={rejecting} onOpenChange={setRejecting}>
        <DialogContent>
          <form onSubmit={reject} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{t("rejectTitle", { name: storeName })}</DialogTitle>
              <DialogDescription>{t("rejectBody")}</DialogDescription>
            </DialogHeader>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium">{t("reason")}</span>
              <textarea name="reason" required minLength={3} maxLength={300} className={textareaClass} data-testid="reject-reason" />
            </label>
            <FormError message={error} />
            <DialogFooter>
              <button type="button" className={secondaryButton} onClick={() => setRejecting(false)}>
                {t("cancel")}
              </button>
              <button type="submit" className={primaryButton} disabled={busy} data-testid="reject-confirm">
                {t("confirmReject")}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
