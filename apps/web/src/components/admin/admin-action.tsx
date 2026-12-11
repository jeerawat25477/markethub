"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/auth/form-parts";
import { primaryButton, secondaryButton, smallButton, textareaClass } from "@/components/seller/ui";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRouter } from "@/i18n/navigation";
import { apiSend } from "@/lib/client-api";
import { useHydrated } from "@/lib/use-hydrated";

const KNOWN = new Set([
  "already_decided", "invalid_transition", "not_publishable", "already_suspended", "not_suspended", "insufficient_available",
  "cannot_change_self", "last_admin", "no_store", "already_banned", "not_banned", "not_overdue", "wrong_state",
  "already_hidden", "not_hidden", "not_failed", "not_found",
  // Phase 7B
  "taken", "in_use", "bad_parent", "too_deep", "bad_sections", "not_active", "unsupported_type", "too_large", "upload_missing",
  "foreign_key", "already_used", "bad_window", "in_past", "too_long", "not_on_sale", "not_a_discount", "overlap", "already_started",
  "not_running", "already_disabled", "bad_eta", "last_method", "range_too_long", "bad_range", "bad_date", "too_many_rows",
]);
export const adminErrorKey = (code: string | null | undefined) => (code && KNOWN.has(code) ? code : "generic");

type Props = {
  path: string;
  method?: "POST" | "PATCH" | "PUT" | "DELETE";
  label: string;
  /** Toast after it worked. */
  done: string;
  testId?: string;
  variant?: "small" | "primary" | "secondary";
  /** Ask first in a dialog; with `reason` the admin must type one (3–300 characters), sent as { reason }. */
  dialog?: { title: string; body: string; confirm: string; reason?: boolean; checkbox?: { name: string; label: string; defaultChecked?: boolean } };
  body?: Record<string, unknown>;
};

/** One admin button: optional confirm/reason dialog, then POST, toast and refresh. */
export function AdminAction({ path, method = "POST", label, done, testId, variant = "small", dialog, body }: Props) {
  const t = useTranslations("Admin");
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(extra: Record<string, unknown> = {}) {
    setBusy(true);
    const payload = { ...body, ...extra };
    const { error } = await apiSend(method, path, method === "DELETE" && Object.keys(payload).length === 0 ? undefined : payload);
    setBusy(false);
    if (error) {
      const message = t(`errors.${adminErrorKey(error.code)}`);
      if (dialog) setError(message);
      else toast.error(message);
      return;
    }
    setOpen(false);
    toast.success(done);
    router.refresh();
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const extra: Record<string, unknown> = {};
    if (dialog?.reason) {
      const reason = String(form.get("reason") ?? "").trim();
      if (reason.length < 3) return void setError(t("reasonRequired"));
      extra.reason = reason;
    }
    if (dialog?.checkbox) extra[dialog.checkbox.name] = form.get(dialog.checkbox.name) === "on";
    void send(extra);
  }

  const cls = variant === "primary" ? primaryButton : variant === "secondary" ? secondaryButton : smallButton;
  return (
    <>
      <button
        type="button"
        className={cls}
        disabled={busy || !hydrated}
        onClick={() => (dialog ? (setError(null), setOpen(true)) : void send())}
        data-testid={testId}
      >
        {label}
      </button>
      {dialog ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <form onSubmit={submit} className="space-y-4">
              <DialogHeader>
                <DialogTitle>{dialog.title}</DialogTitle>
                <DialogDescription>{dialog.body}</DialogDescription>
              </DialogHeader>
              {dialog.reason ? (
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium">{t("reason")}</span>
                  <textarea name="reason" required minLength={3} maxLength={300} className={textareaClass} data-testid={testId ? `${testId}-reason` : undefined} />
                </label>
              ) : null}
              {dialog.checkbox ? (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name={dialog.checkbox.name} defaultChecked={dialog.checkbox.defaultChecked} className="size-4" />
                  {dialog.checkbox.label}
                </label>
              ) : null}
              <FormError message={error} />
              <DialogFooter>
                <button type="button" className={secondaryButton} onClick={() => setOpen(false)}>
                  {t("cancel")}
                </button>
                <button type="submit" className={primaryButton} disabled={busy} data-testid={testId ? `${testId}-confirm` : undefined}>
                  {dialog.confirm}
                </button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
