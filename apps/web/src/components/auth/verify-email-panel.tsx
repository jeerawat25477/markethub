"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { useSecondClock, useSessionValue } from "@/hooks/use-browser";
import { getPathname } from "@/i18n/navigation";
import { authClient, pendingEmail } from "@/lib/auth-client";
import { authErrorKey } from "@/lib/auth-errors";
import { FormError } from "./form-parts";

const COOLDOWN_SECONDS = 60;

/** "Check your email" with a resend button that waits a minute between sends. */
export function VerifyEmailPanel() {
  const t = useTranslations("Auth");
  const te = useTranslations("Auth.errors");
  const locale = useLocale();
  const email = useSessionValue(pendingEmail.get);
  const now = useSecondClock();
  // The link was just sent by sign-up or sign-in, so start with a cooldown
  const [sentAt, setSentAt] = useState(() => Math.floor(Date.now() / 1000));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wait = now === null ? COOLDOWN_SECONDS : Math.max(0, sentAt + COOLDOWN_SECONDS - now);

  async function resend() {
    if (!email) return;
    setPending(true);
    setError(null);
    const { error } = await authClient.sendVerificationEmail({
      email,
      callbackURL: getPathname({ href: "/verify-email/done", locale }),
    });
    setPending(false);
    if (error) {
      setError(te(authErrorKey(error)));
      return;
    }
    setSentAt(Math.floor(Date.now() / 1000));
    toast.success(t("resent"));
  }

  return (
    <div className="flex flex-col gap-4 text-sm">
      <p data-testid="verify-sent">{email ? t("verifySent", { email }) : t("verifySentNoEmail")}</p>
      <p className="text-muted-foreground">{t("verifyCheckSpam")}</p>
      <FormError message={error} />
      {email ? (
        <button
          type="button"
          onClick={resend}
          disabled={pending || wait > 0}
          className="h-10 rounded-full border bg-background px-4 font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
        >
          {wait > 0 ? t("resendIn", { seconds: wait }) : t("resend")}
        </button>
      ) : null}
    </div>
  );
}
