"use client";

import type { MeResponse } from "@repo/contracts";
import { useTranslations } from "next-intl";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Field, FormError, PasswordField } from "@/components/auth/form-parts";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { authErrorKey } from "@/lib/auth-errors";
import { apiSend } from "@/lib/client-api";
import { formatPhone, isThaiPhone, normalizePhone } from "@/lib/phone";

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border bg-surface p-5">
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const secondaryButton =
  "h-10 rounded-full border bg-background px-5 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60";
const primaryButton =
  "h-10 rounded-full bg-cta px-5 text-sm font-semibold text-cta-foreground hover:bg-cta-hover focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60";

export function ProfileForm({ me }: { me: MeResponse }) {
  const t = useTranslations("Account");
  const te = useTranslations("Auth.errors");
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const phoneRaw = normalizePhone(String(form.get("phone") ?? ""));
    if (phoneRaw && !isThaiPhone(phoneRaw)) {
      setPhoneError(t("phoneInvalid"));
      return;
    }
    setPhoneError(null);
    const locale = form.get("locale") === "en" ? "en" : "th";
    setPending(true);
    setError(null);
    const { error } = await apiSend<MeResponse>("PATCH", "/api/account/profile", {
      name: String(form.get("name") ?? "").trim(),
      phone: phoneRaw || null,
      marketingOptIn: form.get("marketing") === "on",
      locale,
    });
    setPending(false);
    if (error) {
      setError(te(authErrorKey(error)));
      return;
    }
    toast.success(t("saved"));
    // Show the site in the language they picked
    if (locale !== me.user.locale) router.replace("/account/profile", { locale });
    else router.refresh();
  }

  return (
    <Card title={t("profileTitle")}>
      <form onSubmit={onSubmit} className="flex max-w-md flex-col gap-4">
        <Field label={t("name")} name="name" defaultValue={me.user.name} autoComplete="name" required maxLength={80} />
        <div className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">{t("email")}</span>
          <span>
            {me.user.email}{" "}
            {me.user.emailVerified ? <span className="ml-1 rounded bg-success/10 px-1.5 py-0.5 text-xs text-success">{t("emailVerified")}</span> : null}
          </span>
        </div>
        <Field
          label={t("phone")}
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          defaultValue={me.profile.phone ? formatPhone(me.profile.phone) : ""}
          hint={t("phoneHint")}
          error={phoneError}
        />
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">{t("language")}</span>
          <select name="locale" defaultValue={me.user.locale} className="h-10 rounded-lg border bg-background px-2.5">
            <option value="th">ไทย</option>
            <option value="en">English</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="marketing" defaultChecked={me.profile.marketingOptIn} className="size-4 accent-primary" />
          {t("marketing")}
        </label>
        <FormError message={error} />
        <div>
          <button type="submit" disabled={pending} className={primaryButton}>
            {pending ? t("saving") : t("save")}
          </button>
        </div>
      </form>
    </Card>
  );
}

export function PasswordCard() {
  const t = useTranslations("Account");
  const ta = useTranslations("Auth");
  const te = useTranslations("Auth.errors");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    setPending(true);
    setError(null);
    const { error } = await authClient.changePassword({
      currentPassword: String(form.get("current") ?? ""),
      newPassword: String(form.get("next") ?? ""),
      revokeOtherSessions: form.get("revoke") === "on",
    });
    setPending(false);
    if (error) {
      setError(te(authErrorKey(error)));
      return;
    }
    formEl.reset();
    toast.success(t("passwordChanged"));
  }

  return (
    <Card title={t("passwordTitle")}>
      <form onSubmit={onSubmit} className="flex max-w-md flex-col gap-4">
        <PasswordField label={t("currentPassword")} name="current" autoComplete="current-password" required />
        <PasswordField label={t("newPassword")} name="next" autoComplete="new-password" required minLength={8} maxLength={128} hint={ta("passwordHint")} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="revoke" defaultChecked className="size-4 accent-primary" />
          {t("signOutOthers")}
        </label>
        <FormError message={error} />
        <div>
          <button type="submit" disabled={pending} className={secondaryButton}>
            {pending ? t("saving") : t("changePassword")}
          </button>
        </div>
      </form>
    </Card>
  );
}

export function SessionsCard() {
  const t = useTranslations("Account");
  const te = useTranslations("Auth.errors");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function revoke() {
    setPending(true);
    setError(null);
    const { error } = await authClient.revokeOtherSessions();
    setPending(false);
    if (error) setError(te(authErrorKey(error)));
    else toast.success(t("revoked"));
  }

  return (
    <Card title={t("sessionsTitle")}>
      <p className="mb-4 max-w-prose text-sm text-muted-foreground">{t("sessionsBody")}</p>
      <FormError message={error} />
      <button type="button" onClick={revoke} disabled={pending} className={secondaryButton}>
        {t("revokeOthers")}
      </button>
    </Card>
  );
}
