"use client";

import { Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { CARRIERS, TRACKING_NUMBER_PATTERN, type FulfillmentStatus } from "@repo/contracts";
import { FormError } from "@/components/auth/form-parts";
import { errorKey } from "@/components/seller/error-text";
import { primaryButton, secondaryButton, selectClass } from "@/components/seller/ui";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRouter } from "@/i18n/navigation";
import { apiSend } from "@/lib/client-api";
import { useHydrated } from "@/lib/use-hydrated";

/** The next step for a seller order: pack it, then ship it with a tracking number. */
export function OrderActions({ id, status }: { id: string; status: FulfillmentStatus }) {
  const t = useTranslations("SellerOrders");
  const ts = useTranslations("Shipment");
  const te = useTranslations("Seller.errors");
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [shipping, setShipping] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status !== "unfulfilled" && status !== "packed") return null;

  async function pack() {
    setBusy(true);
    const { error } = await apiSend("POST", `/api/seller/orders/${id}/pack`);
    setBusy(false);
    if (error) return void toast.error(te(errorKey(error.code)));
    toast.success(t("packedToast"));
    router.refresh();
  }

  async function ship(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const trackingNumber = String(form.get("trackingNumber") ?? "").trim();
    if (!new RegExp(TRACKING_NUMBER_PATTERN).test(trackingNumber)) return void setError(t("trackingInvalid"));
    setBusy(true);
    const { error } = await apiSend("POST", `/api/seller/orders/${id}/ship`, { carrier: form.get("carrier"), trackingNumber });
    setBusy(false);
    if (error) return void setError(te(errorKey(error.code)));
    setShipping(false);
    toast.success(t("shippedToast"));
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-surface p-4 print:hidden">
      <p className="flex-1 text-sm">{status === "unfulfilled" ? t("nextPack") : t("nextShip")}</p>
      {status === "unfulfilled" ? (
        <button type="button" className={primaryButton} disabled={busy || !hydrated} onClick={pack} data-testid="pack">
          {t("pack")}
        </button>
      ) : (
        <button type="button" className={primaryButton} disabled={busy || !hydrated} onClick={() => (setError(null), setShipping(true))} data-testid="ship">
          {t("ship")}
        </button>
      )}
      <Dialog open={shipping} onOpenChange={setShipping}>
        <DialogContent>
          <form onSubmit={ship} className="space-y-4" noValidate>
            <DialogHeader>
              <DialogTitle>{t("shipTitle")}</DialogTitle>
              <DialogDescription>{t("shipBody")}</DialogDescription>
            </DialogHeader>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium">{t("carrier")}</span>
              <select name="carrier" className={selectClass} defaultValue="thailand_post" data-testid="carrier">
                {CARRIERS.map((c) => (
                  <option key={c} value={c}>
                    {ts(`carrier.${c}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium">{t("trackingNumber")}</span>
              <input
                name="trackingNumber"
                required
                maxLength={40}
                autoComplete="off"
                className="h-10 rounded-lg border bg-background px-2.5 font-mono text-sm uppercase"
                aria-describedby="tracking-hint"
                data-testid="tracking-input"
              />
              <span id="tracking-hint" className="text-xs text-muted-foreground">
                {t("trackingHint")}
              </span>
            </label>
            <FormError message={error} />
            <DialogFooter>
              <button type="button" className={secondaryButton} onClick={() => setShipping(false)}>
                {t("cancel")}
              </button>
              <button type="submit" className={primaryButton} disabled={busy} data-testid="ship-confirm">
                {t("confirmShip")}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Opens the browser's print dialog for the packing slip. */
export function PrintButton() {
  const t = useTranslations("SellerOrders");
  const hydrated = useHydrated();
  return (
    <button
      type="button"
      disabled={!hydrated}
      onClick={() => window.print()}
      className="inline-flex h-8 items-center gap-1 rounded-md border bg-background px-3 text-xs font-medium hover:bg-muted print:hidden"
    >
      <Printer className="size-3.5" aria-hidden /> {t("print")}
    </button>
  );
}
