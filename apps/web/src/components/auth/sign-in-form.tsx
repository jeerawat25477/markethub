"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { getPathname, useRouter as useIntlRouter } from "@/i18n/navigation";
import { authClient, pendingEmail } from "@/lib/auth-client";
import { authErrorKey } from "@/lib/auth-errors";
import { safeNext } from "@/lib/safe-next";
import { Field, FormError, PasswordField, SubmitButton } from "./form-parts";

export function SignInForm() {
  const t = useTranslations("Auth");
  const te = useTranslations("Auth.errors");
  const locale = useLocale();
  const router = useRouter();
  const intlRouter = useIntlRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setPending(true);
    setError(null);
    // No callbackURL: with one, the client would navigate there itself after signing in.
    // (A verification link re-sent here lands on the home page, signed in.)
    const { error } = await authClient.signIn.email({ email, password });
    if (error) {
      setPending(false);
      if (error.code === "EMAIL_NOT_VERIFIED") {
        pendingEmail.set(email);
        intlRouter.push("/verify-email");
        return;
      }
      setError(te(authErrorKey(error)));
      return;
    }
    router.replace(next ?? getPathname({ href: "/", locale }));
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate={false}>
      <Field label={t("email")} name="email" type="email" autoComplete="email" required inputMode="email" />
      <PasswordField label={t("password")} name="password" autoComplete="current-password" required minLength={8} />
      <FormError message={error} />
      <SubmitButton pending={pending} pendingLabel={t("submitting")}>
        {t("signInSubmit")}
      </SubmitButton>
    </form>
  );
}
