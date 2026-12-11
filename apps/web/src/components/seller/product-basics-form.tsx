"use client";

import type { SellerMetaDto, SellerProductDetail } from "@repo/contracts";
import { Plus, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/auth/form-parts";
import { useRouter } from "@/i18n/navigation";
import { apiSend } from "@/lib/client-api";
import { useHydrated } from "@/lib/use-hydrated";
import { errorKey } from "./error-text";
import { primaryButton, selectClass, smallButton, textareaClass } from "./ui";

type Spec = { attributeId: string; value: string };

/**
 * Title, description, category, brand and (when editing) the specification list.
 * Creating posts a draft and opens its page; editing returns the new detail.
 */
export function ProductBasicsForm({
  meta,
  product,
  onSaved,
}: {
  meta: SellerMetaDto;
  product?: SellerProductDetail;
  onSaved?: (p: SellerProductDetail) => void;
}) {
  const t = useTranslations("Seller");
  const te = useTranslations("Seller.errors");
  const locale = useLocale() as "th" | "en";
  const router = useRouter();
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [specs, setSpecs] = useState<Spec[]>(product?.attributes ?? []);
  const readOnly = product?.status === "archived";

  // Leaf categories grouped under their parent for <optgroup>
  const groups = useMemo(() => {
    const map = new Map<string, SellerMetaDto["categories"]>();
    for (const c of meta.categories) {
      const key = c.parent[locale] || "";
      map.set(key, [...(map.get(key) ?? []), c]);
    }
    return [...map];
  }, [meta.categories, locale]);
  const specAttributes = meta.attributes.filter((a) => !a.isVariantAxis);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const body = {
      title: String(form.get("title") ?? "").trim(),
      description: String(form.get("description") ?? "").trim(),
      categoryId: String(form.get("categoryId") ?? ""),
      brandId: String(form.get("brandId") ?? "") || null,
    };
    setPending(true);
    setError(null);
    if (!product) {
      const { data, error } = await apiSend<{ id: string }>("POST", "/api/seller/products", body);
      if (error) {
        setPending(false);
        return void setError(te(errorKey(error.code)));
      }
      toast.success(t("productCreated"));
      router.push(`/seller/products/${data.id}`);
      return;
    }
    const attributes = specs.filter((s) => s.attributeId && s.value.trim()).map((s) => ({ attributeId: s.attributeId, value: s.value.trim() }));
    const { data, error } = await apiSend<SellerProductDetail>("PATCH", `/api/seller/products/${product.id}`, { ...body, attributes });
    setPending(false);
    if (error) return void setError(te(errorKey(error.code)));
    toast.success(t("saved"));
    onSaved?.(data);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" data-testid="product-form">
      <Field label={t("productTitle")} name="title" required minLength={3} maxLength={200} defaultValue={product?.title} disabled={readOnly} />
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">{t("productDescription")}</span>
        <textarea name="description" maxLength={5000} rows={5} className={textareaClass} defaultValue={product?.description} disabled={readOnly} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">{t("category")}</span>
          <select name="categoryId" required defaultValue={product?.categoryId ?? ""} className={selectClass} disabled={readOnly} data-testid="category-select">
            <option value="" disabled>
              {t("chooseCategory")}
            </option>
            {groups.map(([parent, cats]) => (
              <optgroup key={parent} label={parent}>
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name[locale]}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">{t("brand")}</span>
          <select name="brandId" defaultValue={product?.brandId ?? ""} className={selectClass} disabled={readOnly}>
            <option value="">{t("noBrand")}</option>
            {meta.brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {product ? (
        <fieldset className="space-y-2 text-sm">
          <legend className="mb-1 font-medium">{t("specs")}</legend>
          {specs.map((s, i) => (
            <div key={i} className="flex gap-2">
              <select
                aria-label={t("specName")}
                value={s.attributeId}
                onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? { ...x, attributeId: e.target.value } : x)))}
                className={`${selectClass} w-40`}
                disabled={readOnly}
              >
                <option value="">{t("chooseSpec")}</option>
                {specAttributes.map((a) => (
                  <option key={a.id} value={a.id} disabled={specs.some((x, j) => j !== i && x.attributeId === a.id)}>
                    {a.name[locale]}
                  </option>
                ))}
              </select>
              <input
                aria-label={t("specValue")}
                value={s.value}
                maxLength={200}
                onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
                className="h-10 min-w-0 flex-1 rounded-lg border bg-background px-2.5"
                disabled={readOnly}
              />
              <button type="button" className={smallButton} aria-label={t("removeSpec")} onClick={() => setSpecs(specs.filter((_, j) => j !== i))} disabled={readOnly}>
                <X className="size-4" aria-hidden />
              </button>
            </div>
          ))}
          {specs.length < specAttributes.length && !readOnly ? (
            <button type="button" className={smallButton} onClick={() => setSpecs([...specs, { attributeId: "", value: "" }])}>
              <Plus className="size-4" aria-hidden /> {t("addSpec")}
            </button>
          ) : null}
        </fieldset>
      ) : null}
      <FormError message={error} />
      {!readOnly ? (
        <div>
          <button type="submit" disabled={pending || !hydrated} className={primaryButton} data-testid="product-save">
            {pending ? t("saving") : product ? t("save") : t("createDraft")}
          </button>
        </div>
      ) : null}
    </form>
  );
}
