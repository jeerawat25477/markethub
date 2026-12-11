"use client";

import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import type { SellerReturnDto } from "@repo/contracts";
import { FormError } from "@/components/auth/form-parts";
import { errorKey } from "@/components/seller/error-text";
import { primaryButton, secondaryButton, smallButton, textareaClass } from "@/components/seller/ui";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRouter } from "@/i18n/navigation";
import { money } from "@/lib/catalog";
import { apiSend } from "@/lib/client-api";
import { useHydrated } from "@/lib/use-hydrated";

function useAction() {
  const te = useTranslations("Seller.errors");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(path: string, body: unknown, ok: string) {
    setBusy(true);
    setError(null);
    const res = await apiSend("POST", path, body);
    setBusy(false);
    if (res.error) {
      setError(te(errorKey(res.error.code)));
      return false;
    }
    toast.success(ok);
    router.refresh();
    return true;
  }
  return { busy, error, setError, run };
}

/** A dialog asking for a reason before a step the buyer will read about. */
function ReasonDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body?: string;
  label: string;
  confirm: string;
  cancel: string;
  busy: boolean;
  error: string | null;
  onSubmit: (reason: string) => void;
  testId: string;
}) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <form
          className="space-y-4"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            props.onSubmit(String(new FormData(e.currentTarget).get("reason") ?? "").trim());
          }}
        >
          <DialogHeader>
            <DialogTitle>{props.title}</DialogTitle>
            {props.body && <DialogDescription>{props.body}</DialogDescription>}
          </DialogHeader>
          <label className="grid gap-1 text-sm">
            <span className="font-medium">{props.label}</span>
            <textarea name="reason" required minLength={3} maxLength={300} className={textareaClass} data-testid={`${props.testId}-reason`} />
          </label>
          <FormError message={props.error} />
          <DialogFooter>
            <button type="button" className={secondaryButton} onClick={() => props.onOpenChange(false)}>
              {props.cancel}
            </button>
            <button type="submit" className={primaryButton} disabled={props.busy} data-testid={`${props.testId}-yes`}>
              {props.confirm}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The store cancels a paid part it cannot send (before shipping); the buyer is refunded in full. */
export function SellerCancel({ id }: { id: string }) {
  const t = useTranslations("SellerOrders");
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <>
      <button type="button" className={secondaryButton} disabled={!hydrated} onClick={() => setOpen(true)} data-testid="seller-cancel">
        {t("cancelOrder")}
      </button>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        title={t("cancelTitle")}
        body={t("cancelBody")}
        label={t("cancelReason")}
        confirm={t("cancelConfirm")}
        cancel={t("keep")}
        busy={busy}
        error={error}
        testId="seller-cancel"
        onSubmit={async (reason) => (await run(`/api/seller/orders/${id}/cancel`, { reason }, t("cancelledToast"))) && setOpen(false)}
      />
    </>
  );
}

/** The store's next step on a return: approve or reject a request, confirm a parcel arrived. */
export function ReturnActions({ ret }: { ret: SellerReturnDto }) {
  const t = useTranslations("SellerReturns");
  const locale = useLocale();
  const hydrated = useHydrated();
  const [rejecting, setRejecting] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const [restock, setRestock] = useState(true);
  const { busy, error, run } = useAction();

  if (ret.status === "requested")
    return (
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primaryButton} disabled={!hydrated || busy} onClick={() => run(`/api/seller/returns/${ret.id}/approve`, undefined, t("approved"))} data-testid="return-approve">
          {t("approve")}
        </button>
        <button type="button" className={secondaryButton} disabled={!hydrated} onClick={() => setRejecting(true)} data-testid="return-reject">
          {t("reject")}
        </button>
        <ReasonDialog
          open={rejecting}
          onOpenChange={setRejecting}
          title={t("rejectTitle")}
          label={t("rejectReason")}
          confirm={t("reject")}
          cancel={t("cancel")}
          busy={busy}
          error={error}
          testId="return-reject"
          onSubmit={async (reason) => (await run(`/api/seller/returns/${ret.id}/reject`, { reason }, t("rejected"))) && setRejecting(false)}
        />
        <FormError message={rejecting ? null : error} />
      </div>
    );
  if (ret.status === "shipped_back")
    return (
      <>
        <button type="button" className={primaryButton} disabled={!hydrated} onClick={() => setReceiving(true)} data-testid="return-receive">
          {t("receive")}
        </button>
        <Dialog open={receiving} onOpenChange={setReceiving}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("receiveTitle")}</DialogTitle>
              <DialogDescription>{t("receiveBody", { amount: money(ret.refund, locale) })}</DialogDescription>
            </DialogHeader>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} className="size-4" data-testid="return-restock" />
              {t("restock")}
            </label>
            <FormError message={error} />
            <DialogFooter>
              <button type="button" className={secondaryButton} onClick={() => setReceiving(false)}>
                {t("cancel")}
              </button>
              <button
                type="button"
                className={primaryButton}
                disabled={busy}
                onClick={async () => (await run(`/api/seller/returns/${ret.id}/receive`, { restock }, t("refunded"))) && setReceiving(false)}
                data-testid="return-receive-yes"
              >
                {t("confirm")}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </>
    );
  return null;
}

/** The store's one reply to a review. */
export function ReplyForm({ id }: { id: string }) {
  const t = useTranslations("SellerReviews");
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useAction();
  if (!open)
    return (
      <button type="button" className={smallButton} disabled={!hydrated} onClick={() => setOpen(true)} data-testid="review-reply">
        {t("reply")}
      </button>
    );
  return (
    <form
      className="grid gap-2"
      onSubmit={async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const reply = String(new FormData(e.currentTarget).get("reply") ?? "").trim();
        if (reply && (await run(`/api/seller/reviews/${id}/reply`, { reply }, t("replied")))) setOpen(false);
      }}
    >
      <textarea name="reply" required maxLength={1000} className={textareaClass} aria-label={t("reply")} data-testid="review-reply-text" />
      <p className="text-xs text-muted-foreground">{t("replyHint")}</p>
      <FormError message={error} />
      <div className="flex gap-2">
        <button type="submit" className={primaryButton} disabled={busy} data-testid="review-reply-send">
          {t("send")}
        </button>
        <button type="button" className={secondaryButton} onClick={() => setOpen(false)}>
          ✕
        </button>
      </div>
    </form>
  );
}
