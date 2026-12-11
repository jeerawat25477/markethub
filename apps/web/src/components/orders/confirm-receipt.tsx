"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { primaryButton, secondaryButton } from "@/components/seller/ui";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRouter } from "@/i18n/navigation";
import { apiSend } from "@/lib/client-api";
import { useHydrated } from "@/lib/use-hydrated";

/** "I received it": asks once, then marks the store's parcel delivered. */
export function ConfirmReceipt({ orderId, sellerOrderId, storeName }: { orderId: string; sellerOrderId: string; storeName: string }) {
  const t = useTranslations("Orders");
  const router = useRouter();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    const { error } = await apiSend("POST", `/api/orders/${orderId}/seller-orders/${sellerOrderId}/received`);
    setBusy(false);
    setOpen(false);
    if (error) return void toast.error(t("receiveFailed"));
    toast.success(t("received"));
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">{t("receiveHint")}</p>
      <button type="button" className={primaryButton} disabled={!hydrated} onClick={() => setOpen(true)} data-testid="confirm-receipt">
        {t("receive")}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("receiveTitle")}</DialogTitle>
            <DialogDescription>{t("receiveBody", { store: storeName })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" className={secondaryButton} onClick={() => setOpen(false)}>
              {t("receiveCancel")}
            </button>
            <button type="button" className={primaryButton} disabled={busy} onClick={confirm} data-testid="confirm-receipt-yes">
              {t("receiveConfirm")}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
