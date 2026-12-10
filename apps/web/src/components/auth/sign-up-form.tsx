"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { brand } from "@/config/brand";
import { getPathname, useRouter } from "@/i18n/navigation";
import { authClient, pendingEmail } from "@/lib/auth-client";
import { authErrorKey } from "@/lib/auth-errors";
import { Field, FormError, PasswordField, SubmitButton } from "./form-parts";

export function SignUpForm() {
  const t = useTranslations("Auth");
  const te = useTranslations("Auth.errors");
  const locale = useLocale();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (password !== form.get("confirm")) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    setPending(true);
    setError(null);
    const { error } = await authClient.signUp.email({
      name,
      email,
      password,
      locale,
      callbackURL: getPathname({ href: "/verify-email/done", locale }),
    });
    setPending(false);
    if (error) {
      setError(te(authErrorKey(error)));
      return;
    }
    pendingEmail.set(email);
    router.push("/verify-email");
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field label={t("name")} name="name" autoComplete="name" required maxLength={80} />
      <Field label={t("email")} name="email" type="email" autoComplete="email" required inputMode="email" />
      <PasswordField label={t("password")} name="password" autoComplete="new-password" required minLength={8} maxLength={128} hint={t("passwordHint")} />
      <PasswordField
        label={t("confirmPassword")}
        name="confirm"
        autoComplete="new-password"
        required
        minLength={8}
        maxLength={128}
        error={mismatch ? t("passwordsDiffer") : null}
      />
      <FormError message={error} />
      <SubmitButton pending={pending} pendingLabel={t("submitting")}>
        {t("signUpSubmit")}
      </SubmitButton>
      <p className="text-xs text-muted-foreground">{t("terms", { brand: brand.name })}</p>
    </form>
  );
}
