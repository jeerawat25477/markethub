"use client";

import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { CARRIERS, RETURN_REASONS, type ReturnDto, TRACKING_NUMBER_PATTERN } from "@repo/contracts";
import { FormError } from "@/components/auth/form-parts";
import { StarInput } from "@/components/reviews/stars";
import { primaryButton, secondaryButton, selectClass, smallButton, StatusPill, textareaClass } from "@/components/seller/ui";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRouter } from "@/i18n/navigation";
import { money } from "@/lib/catalog";
import { apiSend } from "@/lib/client-api";
import { formatDateTime } from "@/lib/orders";
import { useHydrated } from "@/lib/use-hydrated";

const KNOWN = new Set(["wrong_state", "return_window_closed", "return_open", "too_many", "already_reviewed", "not_delivered"]);
function useSend() {
  const t = useTranslations("AfterSales");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send(method: "POST" | "PATCH", path: string, body: unknown, ok: string) {
    setBusy(true);
    setError(null);
    const res = await apiSend(method, path, body);
    setBusy(false);
    if (res.error) {
      setError(res.error.code && KNOWN.has(res.error.code) ? t(`errors.${res.error.code}`) : t("failed"));
      return false;
    }
    toast.success(ok);
    router.refresh();
    return true;
  }
  return { busy, error, setError, send };
}

/** The buyer cancels one store's part before it is packed. */
export function CancelPart({ orderId, sellerOrderId, storeName, amount }: { orderId: string; sellerOrderId: string; storeName: string; amount: number }) {
  const t = useTranslations("AfterSales");
  const locale = useLocale();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const { busy, error, setError, send } = useSend();

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get("reason") ?? "").trim();
    if (reason.length < 2) return setError(t("reason"));
    if (await send("POST", `/api/orders/${orderId}/seller-orders/${sellerOrderId}/cancel`, { reason }, t("cancelled"))) setOpen(false);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">{t("cancelHint")}</p>
      <button type="button" className={secondaryButton} disabled={!hydrated} onClick={() => setOpen(true)} data-testid="cancel-part">
        {t("cancel")}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{t("cancelTitle", { store: storeName })}</DialogTitle>
              <DialogDescription>{t("cancelBody", { amount: money({ amount, currency: "THB" }, locale) })}</DialogDescription>
            </DialogHeader>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">{t("reason")}</span>
              <textarea name="reason" required minLength={2} maxLength={300} className={textareaClass} placeholder={t("reasonPlaceholder")} data-testid="cancel-reason-input" />
            </label>
            <FormError message={error} />
            <DialogFooter>
              <button type="button" className={secondaryButton} onClick={() => setOpen(false)}>
                {t("keep")}
              </button>
              <button type="submit" className={primaryButton} disabled={busy} data-testid="cancel-part-yes">
                {t("confirmCancel")}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type Line = { id: string; title: string; returnable: number };

/** The buyer asks to return some units of a delivered store part. */
export function ReturnRequest({ orderId, sellerOrderId, lines, until }: { orderId: string; sellerOrderId: string; lines: Line[]; until: string }) {
  const t = useTranslations("AfterSales");
  const locale = useLocale();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const { busy, error, setError, send } = useSend();

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const items = lines.map((l) => ({ orderItemId: l.id, quantity: Number(form.get(`qty-${l.id}`) ?? 0) })).filter((i) => i.quantity > 0);
    if (!items.length) return setError(t("pickOne"));
    const body = { items, reason: form.get("reason"), note: String(form.get("note") ?? "").trim() };
    if (await send("POST", `/api/orders/${orderId}/seller-orders/${sellerOrderId}/returns`, body, t("requested"))) setOpen(false);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">{t("returnUntil", { date: formatDateTime(until, locale) })}</p>
      <button type="button" className={secondaryButton} disabled={!hydrated} onClick={() => setOpen(true)} data-testid="return-request">
        {t("returnCta")}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{t("returnTitle")}</DialogTitle>
              <DialogDescription>{t("returnBody")}</DialogDescription>
            </DialogHeader>
            <ul className="space-y-2">
              {lines
                .filter((l) => l.returnable > 0)
                .map((l, i) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 text-sm">
                    <label htmlFor={`qty-${l.id}`} className="min-w-0">
                      <span className="line-clamp-2">{l.title}</span>
                      <span className="text-xs text-muted-foreground">{t("returnable", { count: l.returnable })}</span>
                    </label>
                    <select id={`qty-${l.id}`} name={`qty-${l.id}`} className={selectClass} defaultValue={i === 0 ? 1 : 0} aria-label={t("quantity")} data-testid="return-qty">
                      {Array.from({ length: l.returnable + 1 }, (_, n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
            </ul>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">{t("returnReason")}</span>
              <select name="reason" className={selectClass} defaultValue="damaged" data-testid="return-reason">
                {RETURN_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {t(`reasons.${r}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">{t("note")}</span>
              <textarea name="note" maxLength={1000} className={textareaClass} />
            </label>
            <FormError message={error} />
            <DialogFooter>
              <button type="button" className={secondaryButton} onClick={() => setOpen(false)}>
                {t("dismiss")}
              </button>
              <button type="submit" className={primaryButton} disabled={busy} data-testid="return-send">
                {t("send")}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** One return as the buyer follows it: status, refund, and the next step (ship back or withdraw). */
export function ReturnCard({ ret }: { ret: ReturnDto }) {
  const t = useTranslations("AfterSales");
  const ts = useTranslations("Shipment");
  const locale = useLocale();
  const hydrated = useHydrated();
  const [shipping, setShipping] = useState(false);
  const { busy, error, setError, send } = useSend();

  async function shipBack(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const trackingNumber = String(form.get("tracking") ?? "").trim().toUpperCase();
    if (!new RegExp(TRACKING_NUMBER_PATTERN).test(trackingNumber)) return setError(t("tracking"));
    if (await send("POST", `/api/returns/${ret.id}/ship-back`, { carrier: form.get("carrier"), trackingNumber }, t("shippedBack"))) setShipping(false);
  }

  return (
    <div className="space-y-2 rounded-md border bg-page p-3 text-sm" data-testid="return-card" data-status={ret.status}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{t("returnOf", { date: formatDateTime(ret.createdAt, locale, false) })}</span>
        <StatusPill status={ret.status === "refunded" ? "completed" : ret.status === "rejected" ? "rejected" : "pending"} label={t(`returnStatus.${ret.status}`)} />
      </div>
      <ul className="text-muted-foreground">
        {ret.items.map((i) => (
          <li key={i.orderItemId}>
            {i.title} × {i.quantity}
          </li>
        ))}
      </ul>
      <p>
        {t(`reasons.${ret.reason}`)} · {t("refundAmount", { amount: money(ret.refund, locale) })}
      </p>
      {ret.rejectReason && <p className="text-deal">{t("rejectReason", { reason: ret.rejectReason })}</p>}
      {ret.returnCarrier && ret.returnTracking && (
        <p className="text-muted-foreground">{t("trackingLabel", { carrier: ts(`carrier.${ret.returnCarrier}`), tracking: ret.returnTracking })}</p>
      )}
      {ret.status === "approved" &&
        (shipping ? (
          <form onSubmit={shipBack} className="grid gap-2 sm:grid-cols-[auto_1fr_auto] sm:items-end">
            <label className="grid gap-1">
              <span className="text-xs font-medium">{t("carrier")}</span>
              <select name="carrier" className={selectClass} defaultValue="thailand_post">
                {CARRIERS.map((c) => (
                  <option key={c} value={c}>
                    {ts(`carrier.${c}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1">
              <span className="text-xs font-medium">{t("tracking")}</span>
              <input name="tracking" required className="h-10 rounded-lg border bg-background px-2.5 text-sm uppercase" autoComplete="off" data-testid="return-tracking" />
            </label>
            <button type="submit" className={primaryButton} disabled={busy} data-testid="return-ship-save">
              {t("save")}
            </button>
            <div className="sm:col-span-3">
              <FormError message={error} />
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted-foreground">{t("shipBackHint")}</p>
            <button type="button" className={primaryButton} disabled={!hydrated} onClick={() => setShipping(true)} data-testid="return-ship-back">
              {t("shipBack")}
            </button>
          </div>
        ))}
      {(ret.status === "requested" || ret.status === "approved") && (
        <button
          type="button"
          className={smallButton}
          disabled={!hydrated || busy}
          onClick={() => send("POST", `/api/returns/${ret.id}/cancel`, undefined, t("withdrawn"))}
          data-testid="return-withdraw"
        >
          {t("withdraw")}
        </button>
      )}
    </div>
  );
}

/** Write or edit the review of one received line. */
export function ReviewButton({ orderItemId, title, existing }: { orderItemId: string; title: string; existing?: { id: string; rating: number; body: string } | null }) {
  const t = useTranslations("AfterSales");
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(existing?.rating ?? 5);
  const { busy, error, send } = useSend();

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = String(new FormData(e.currentTarget).get("body") ?? "").trim();
    const ok = existing
      ? await send("PATCH", `/api/reviews/${existing.id}`, { rating, body }, t("reviewSaved"))
      : await send("POST", "/api/reviews", { orderItemId, rating, body }, t("reviewSaved"));
    if (ok) setOpen(false);
  }

  return (
    <>
      <button type="button" className={smallButton} disabled={!hydrated} onClick={() => setOpen(true)} data-testid={existing ? "review-edit" : "review-write"}>
        {existing ? t("editReview") : t("review")}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{t("reviewTitle", { title })}</DialogTitle>
            </DialogHeader>
            <fieldset className="grid gap-1 text-sm">
              <legend className="mb-1 font-medium">{t("rating")}</legend>
              <StarInput value={rating} onChange={setRating} label={(n) => t("stars", { count: n })} />
            </fieldset>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">{t("reviewBody")}</span>
              <textarea name="body" maxLength={2000} defaultValue={existing?.body ?? ""} className={textareaClass} placeholder={t("reviewPlaceholder")} data-testid="review-body" />
            </label>
            <FormError message={error} />
            <DialogFooter>
              <button type="button" className={secondaryButton} onClick={() => setOpen(false)}>
                {t("dismiss")}
              </button>
              <button type="submit" className={primaryButton} disabled={busy} data-testid="review-save">
                {t("save")}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
