"use client";

import type { SellerApplicationDto } from "@repo/contracts";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/auth/form-parts";
import { errorKey } from "@/components/seller/error-text";
import { primaryButton, textareaClass } from "@/components/seller/ui";
import { useRouter } from "@/i18n/navigation";
import { apiSend } from "@/lib/client-api";
import { useHydrated } from "@/lib/use-hydrated";
import { isThaiPhone, normalizePhone } from "@/lib/phone";

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;

export function ApplyForm({ previous }: { previous: SellerApplicationDto | null }) {
  const t = useTranslations("Sell");
  const te = useTranslations("Seller.errors");
  const router = useRouter();
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ slug?: string; phone?: string }>({});

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const storeSlug = String(form.get("storeSlug") ?? "").trim().toLowerCase();
    const contactPhone = normalizePhone(String(form.get("contactPhone") ?? ""));
    const errs = {
      slug: SLUG.test(storeSlug) ? undefined : t("slugInvalid"),
      phone: isThaiPhone(contactPhone) ? undefined : t("phoneInvalid"),
    };
    setFieldErrors(errs);
    if (errs.slug || errs.phone) return;
    setPending(true);
    setError(null);
    const { error } = await apiSend<SellerApplicationDto>("POST", "/api/seller-applications", {
      storeName: String(form.get("storeName") ?? "").trim(),
      storeSlug,
      description: String(form.get("description") ?? "").trim(),
      contactPhone,
      businessType: form.get("businessType") === "company" ? "company" : "individual",
    });
    setPending(false);
    if (error) {
      if (error.code === "slug_taken") setFieldErrors({ slug: te("slug_taken") });
      else setError(te(errorKey(error.code)));
      return;
    }
    toast.success(t("submitted"));
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex max-w-lg flex-col gap-4" data-testid="apply-form">
      <Field label={t("storeName")} name="storeName" required minLength={2} maxLength={60} defaultValue={previous?.storeName} />
      <Field
        label={t("storeSlug")}
        name="storeSlug"
        required
        maxLength={40}
        hint={t("storeSlugHint")}
        error={fieldErrors.slug}
        defaultValue={previous?.storeSlug}
        autoCapitalize="none"
        spellCheck={false}
      />
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">{t("description")}</span>
        <textarea name="description" maxLength={500} className={textareaClass} defaultValue={previous?.description} />
      </label>
      <Field label={t("contactPhone")} name="contactPhone" type="tel" inputMode="tel" required error={fieldErrors.phone} defaultValue={previous?.contactPhone} />
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1.5 font-medium">{t("businessType")}</legend>
        {(["individual", "company"] as const).map((type) => (
          <label key={type} className="flex items-center gap-2">
            <input type="radio" name="businessType" value={type} defaultChecked={(previous?.businessType ?? "individual") === type} className="size-4 accent-primary" />
            {t(type)}
          </label>
        ))}
      </fieldset>
      <FormError message={error} />
      <div>
        <button type="submit" disabled={pending || !hydrated} className={primaryButton} data-testid="apply-submit">
          {pending ? t("submitting") : t("submit")}
        </button>
      </div>
    </form>
  );
}
