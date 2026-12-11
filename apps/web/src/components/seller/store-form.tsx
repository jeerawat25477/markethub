"use client";

import type { SellerStoreDto } from "@repo/contracts";
import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/auth/form-parts";
import { ProductImage } from "@/components/catalog/product-image";
import { apiSend } from "@/lib/client-api";
import { isThaiPhone, normalizePhone } from "@/lib/phone";
import { uploadFile } from "@/lib/upload";
import { useHydrated } from "@/lib/use-hydrated";
import { errorKey } from "./error-text";
import { Panel, primaryButton, smallButton, textareaClass } from "./ui";

export function StoreForm({ initial }: { initial: SellerStoreDto }) {
  const t = useTranslations("Seller");
  const te = useTranslations("Seller.errors");
  const hydrated = useHydrated();
  const logoInput = useRef<HTMLInputElement>(null);
  const [store, setStore] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const readOnly = store.status !== "active";

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const phone = normalizePhone(String(form.get("contactPhone") ?? ""));
    if (phone && !isThaiPhone(phone)) return void setPhoneError(t("phoneInvalid"));
    setPhoneError(null);
    setPending(true);
    setError(null);
    const { data, error } = await apiSend<SellerStoreDto>("PATCH", "/api/seller/store", {
      name: String(form.get("name") ?? "").trim(),
      description: String(form.get("description") ?? ""),
      shippingPolicy: String(form.get("shippingPolicy") ?? ""),
      returnPolicy: String(form.get("returnPolicy") ?? ""),
      contactEmail: String(form.get("contactEmail") ?? "").trim(),
      contactPhone: phone,
    });
    setPending(false);
    if (error) return void setError(te(errorKey(error.code)));
    setStore(data);
    toast.success(t("saved"));
  }

  async function onLogo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPending(true);
    const up = await uploadFile("store_logo", file);
    if ("error" in up) {
      setPending(false);
      return void toast.error(te(errorKey(up.error)));
    }
    const { data, error } = await apiSend<SellerStoreDto>("POST", "/api/seller/store/logo", { key: up.key });
    setPending(false);
    if (error) return void toast.error(te(errorKey(error.code)));
    setStore(data);
    toast.success(t("logoSaved"));
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("storeTitle")}</h1>
      <Panel title={t("logo")}>
        <div className="flex items-center gap-4">
          <div className="relative size-20 overflow-hidden rounded-full border bg-muted">
            {store.logo ? <ProductImage src={store.logo.url} alt={t("logo")} fill sizes="80px" className="object-cover" /> : null}
          </div>
          {!readOnly ? (
            <>
              <input ref={logoInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onLogo} aria-label={t("changeLogo")} tabIndex={-1} />
              <button type="button" className={smallButton} disabled={pending || !hydrated} onClick={() => logoInput.current?.click()}>
                <Upload className="size-4" aria-hidden /> {t("changeLogo")}
              </button>
            </>
          ) : null}
        </div>
      </Panel>
      <Panel title={t("storeDetails")}>
        <form onSubmit={onSubmit} className="flex max-w-xl flex-col gap-4" data-testid="store-form">
          <div className="text-sm">
            <span className="font-medium">{t("storeUrl")}</span> <span className="text-muted-foreground">/{store.slug}</span>
          </div>
          <Field label={t("storeName")} name="name" required minLength={2} maxLength={60} defaultValue={store.name} disabled={readOnly} />
          {(["description", "shippingPolicy", "returnPolicy"] as const).map((name) => (
            <label key={name} className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium">{t(name)}</span>
              <textarea name={name} maxLength={name === "description" ? 1000 : 2000} className={textareaClass} defaultValue={store[name]} disabled={readOnly} />
            </label>
          ))}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("contactEmail")} name="contactEmail" type="email" maxLength={200} defaultValue={store.contactEmail} disabled={readOnly} />
            <Field label={t("contactPhone")} name="contactPhone" type="tel" inputMode="tel" defaultValue={store.contactPhone} error={phoneError} disabled={readOnly} />
          </div>
          <FormError message={error} />
          {!readOnly ? (
            <div>
              <button type="submit" disabled={pending || !hydrated} className={primaryButton} data-testid="store-save">
                {pending ? t("saving") : t("save")}
              </button>
            </div>
          ) : null}
        </form>
      </Panel>
    </div>
  );
}
