"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { getPathname, Link } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { authErrorKey } from "@/lib/auth-errors";
import { Field, FormError, PasswordField, SubmitButton } from "./form-parts";

/** Always shows the same confirmation, so the form never reveals whether an email has an account. */
export function ForgotPasswordForm() {
  const t = useTranslations("Auth");
  const te = useTranslations("Auth.errors");
  const locale = useLocale();
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    setPending(true);
    setError(null);
    const { error } = await authClient.requestPasswordReset({
      email,
      redirectTo: getPathname({ href: "/reset-password", locale }),
    });
    setPending(false);
    // Only rate limiting and network problems are worth telling; "no such user" is not
    if (error && (error.status === 429 || error.status === 0)) {
      setError(te(authErrorKey(error)));
      return;
    }
    setSent(true);
  }

  if (sent) {
    return (
      <p role="status" data-testid="forgot-sent" className="text-sm">
        {t("forgotSent")}
      </p>
    );
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t("forgotBody")}</p>
      <Field label={t("email")} name="email" type="email" autoComplete="email" required inputMode="email" />
      <FormError message={error} />
      <SubmitButton pending={pending} pendingLabel={t("submitting")}>
        {t("forgotSubmit")}
      </SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ token, linkError }: { token: string | null; linkError: boolean }) {
  const t = useTranslations("Auth");
  const te = useTranslations("Auth.errors");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [mismatch, setMismatch] = useState(false);
  const [error, setError] = useState<string | null>(linkError ? te("invalidToken") : token ? null : t("resetMissingToken"));

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    const form = new FormData(e.currentTarget);
    const newPassword = String(form.get("password") ?? "");
    if (newPassword !== form.get("confirm")) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    setPending(true);
    setError(null);
    const { error } = await authClient.resetPassword({ newPassword, token });
    setPending(false);
    if (error) {
      setError(te(authErrorKey(error)));
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <div className="flex flex-col gap-4 text-sm">
        <p role="status">{t("resetDone")}</p>
        <Link href="/sign-in" className="h-10 rounded-full bg-cta px-4 py-2.5 text-center font-semibold text-cta-foreground hover:bg-cta-hover">
          {t("signInSubmit")}
        </Link>
      </div>
    );
  }
  const usable = Boolean(token) && !linkError;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t("resetBody")}</p>
      {usable ? (
        <>
          <PasswordField label={t("newPassword")} name="password" autoComplete="new-password" required minLength={8} maxLength={128} hint={t("passwordHint")} />
          <PasswordField
            label={t("confirmPassword")}
            name="confirm"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            error={mismatch ? t("passwordsDiffer") : null}
          />
        </>
      ) : null}
      <FormError message={error} />
      {usable ? (
        <SubmitButton pending={pending} pendingLabel={t("submitting")}>
          {t("resetSubmit")}
        </SubmitButton>
      ) : (
        <Link href="/forgot-password" className="text-sm text-link underline underline-offset-4 hover:decoration-2">
          {t("forgotSubmit")}
        </Link>
      )}
    </form>
  );
}
