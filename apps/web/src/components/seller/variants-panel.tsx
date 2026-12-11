"use client";

import { bahtToSatang, type SellerProductDetail, type SellerVariantDto } from "@repo/contracts";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/auth/form-parts";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiSend } from "@/lib/client-api";
import { money } from "@/lib/catalog";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";
import { errorKey } from "./error-text";
import { Panel, primaryButton, secondaryButton, selectClass, smallButton } from "./ui";

const SKU = /^[A-Z0-9][A-Z0-9-]{1,38}[A-Z0-9]$/;
const toBaht = (satang: number) => (satang / 100).toFixed(2);

type Editing = { mode: "new" } | { mode: "edit"; variant: SellerVariantDto } | null;

export function VariantsPanel({ product, onChange }: { product: SellerProductDetail; onChange: (p: SellerProductDetail) => void }) {
  const t = useTranslations("Seller");
  const te = useTranslations("Seller.errors");
  const locale = useLocale();
  const hydrated = useHydrated();
  const [editing, setEditing] = useState<Editing>(null);
  const [stockFor, setStockFor] = useState<SellerVariantDto | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const readOnly = product.status === "archived";

  async function toggle(v: SellerVariantDto) {
    setBusy(v.id);
    const { data, error } = await apiSend<SellerProductDetail>("PATCH", `/api/seller/variants/${v.id}`, { isActive: !v.isActive });
    setBusy(null);
    if (error) return void toast.error(te(errorKey(error.code)));
    onChange(data);
  }

  const optionText = (o: Record<string, string>) => [o.color, o.size].filter(Boolean).join(" / ") || t("noOptions");

  return (
    <Panel
      title={t("variantsTitle")}
      action={
        !readOnly ? (
          <button type="button" className={smallButton} onClick={() => setEditing({ mode: "new" })} disabled={!hydrated} data-testid="add-variant">
            {t("addVariant")}
          </button>
        ) : null
      }
    >
      {product.variants.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noVariants")}</p>
      ) : (
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-2 py-1 font-medium">{t("sku")}</th>
                <th className="px-2 py-1 font-medium">{t("options")}</th>
                <th className="px-2 py-1 text-right font-medium">{t("price")}</th>
                <th className="px-2 py-1 text-right font-medium">{t("stock")}</th>
                <th className="px-2 py-1 font-medium">{t("onSale")}</th>
                <th className="px-2 py-1">
                  <span className="sr-only">{t("actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {product.variants.map((v) => (
                <tr key={v.id} className={cn(!v.isActive && "text-muted-foreground")} data-testid="variant-row" data-sku={v.sku}>
                  <td className="px-2 py-2 font-mono text-xs">{v.sku}</td>
                  <td className="px-2 py-2">{optionText(v.options)}</td>
                  <td className="px-2 py-2 text-right whitespace-nowrap">
                    {money(v.price, locale)}
                    {v.compareAt ? <span className="block text-xs text-muted-foreground line-through">{money(v.compareAt, locale)}</span> : null}
                  </td>
                  <td className="px-2 py-2 text-right whitespace-nowrap">
                    <span className={cn(v.available <= v.lowStockThreshold && v.isActive && "font-medium text-destructive")} data-testid="variant-available">
                      {v.available}
                    </span>
                    {v.reserved > 0 ? <span className="block text-xs text-muted-foreground">{t("reservedCount", { count: v.reserved })}</span> : null}
                  </td>
                  <td className="px-2 py-2">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={v.isActive}
                        disabled={readOnly || busy === v.id || !hydrated}
                        onChange={() => toggle(v)}
                        aria-label={t("onSaleFor", { sku: v.sku })}
                      />
                    </label>
                  </td>
                  <td className="px-2 py-2">
                    {!readOnly ? (
                      <div className="flex justify-end gap-1">
                        <button type="button" className={smallButton} onClick={() => setStockFor(v)} disabled={!hydrated} data-testid="adjust-stock">
                          {t("adjustStock")}
                        </button>
                        <button type="button" className={smallButton} onClick={() => setEditing({ mode: "edit", variant: v })} disabled={!hydrated}>
                          {t("edit")}
                        </button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {editing ? (
            <VariantForm
              key={editing.mode === "edit" ? editing.variant.id : "new"}
              productId={product.id}
              variant={editing.mode === "edit" ? editing.variant : null}
              onDone={(p) => {
                setEditing(null);
                onChange(p);
                toast.success(t("saved"));
              }}
              onCancel={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={stockFor !== null} onOpenChange={(open) => !open && setStockFor(null)}>
        <DialogContent>
          {stockFor ? (
            <StockForm
              key={stockFor.id}
              variant={stockFor}
              onDone={(p) => {
                setStockFor(null);
                onChange(p);
                toast.success(t("stockSaved"));
              }}
              onCancel={() => setStockFor(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

function VariantForm({
  productId,
  variant,
  onDone,
  onCancel,
}: {
  productId: string;
  variant: SellerVariantDto | null;
  onDone: (p: SellerProductDetail) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("Seller");
  const te = useTranslations("Seller.errors");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errs, setErrs] = useState<{ sku?: string; price?: string; compareAt?: string; stock?: string }>({});

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const sku = String(form.get("sku") ?? "").trim().toUpperCase();
    const price = bahtToSatang(String(form.get("price") ?? ""));
    const compareRaw = String(form.get("compareAt") ?? "").trim();
    const compareAt = compareRaw ? bahtToSatang(compareRaw) : null;
    const stockRaw = String(form.get("stock") ?? "0").trim();
    const stock = /^\d{1,7}$/.test(stockRaw) ? Number(stockRaw) : null;
    const next = {
      sku: SKU.test(sku) ? undefined : t("skuInvalid"),
      price: price !== null && price >= 100 ? undefined : t("priceInvalid"),
      compareAt: compareRaw && compareAt === null ? t("priceInvalid") : compareAt !== null && price !== null && compareAt <= price ? te("compare_at_not_above_price") : undefined,
      stock: variant || stock !== null ? undefined : t("stockInvalid"),
    };
    setErrs(next);
    if (Object.values(next).some(Boolean)) return;
    const options = Object.fromEntries(
      (["color", "size"] as const).map((k) => [k, String(form.get(k) ?? "").trim()] as const).filter(([, v]) => v),
    );
    const threshold = Number(form.get("lowStockThreshold") ?? 5);
    setPending(true);
    setError(null);
    const res = variant
      ? await apiSend<SellerProductDetail>("PATCH", `/api/seller/variants/${variant.id}`, { sku, options, price, compareAt, lowStockThreshold: threshold })
      : await apiSend<SellerProductDetail>("POST", `/api/seller/products/${productId}/variants`, { sku, options, price, compareAt, stock, lowStockThreshold: threshold });
    setPending(false);
    if (res.error) {
      if (res.error.code === "sku_taken") return void setErrs({ sku: te("sku_taken") });
      return void setError(te(errorKey(res.error.code)));
    }
    onDone(res.data);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" data-testid="variant-form">
      <DialogHeader>
        <DialogTitle>{variant ? t("editVariant") : t("addVariant")}</DialogTitle>
      </DialogHeader>
      <Field label={t("sku")} name="sku" required maxLength={40} defaultValue={variant?.sku} hint={t("skuHint")} error={errs.sku} autoCapitalize="characters" spellCheck={false} />
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("color")} name="color" maxLength={40} defaultValue={variant?.options.color} />
        <Field label={t("size")} name="size" maxLength={40} defaultValue={variant?.options.size} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("priceBaht")} name="price" inputMode="decimal" required defaultValue={variant ? toBaht(variant.price.amount) : ""} error={errs.price} />
        <Field
          label={t("compareAtBaht")}
          name="compareAt"
          inputMode="decimal"
          defaultValue={variant?.compareAt ? toBaht(variant.compareAt.amount) : ""}
          hint={t("compareAtHint")}
          error={errs.compareAt}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {!variant ? <Field label={t("initialStock")} name="stock" inputMode="numeric" defaultValue="0" error={errs.stock} /> : null}
        <Field label={t("lowStockThreshold")} name="lowStockThreshold" type="number" min={0} max={10000} defaultValue={String(variant?.lowStockThreshold ?? 5)} />
      </div>
      <FormError message={error} />
      <DialogFooter>
        <button type="button" className={secondaryButton} onClick={onCancel}>
          {t("cancel")}
        </button>
        <button type="submit" className={primaryButton} disabled={pending} data-testid="variant-save">
          {pending ? t("saving") : t("save")}
        </button>
      </DialogFooter>
    </form>
  );
}

function StockForm({ variant, onDone, onCancel }: { variant: SellerVariantDto; onDone: (p: SellerProductDetail) => void; onCancel: () => void }) {
  const t = useTranslations("Seller");
  const te = useTranslations("Seller.errors");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const mode = form.get("mode") === "add" ? "add" : "set";
    const raw = String(form.get("quantity") ?? "").trim();
    if (!(mode === "add" ? /^-?\d{1,7}$/ : /^\d{1,7}$/).test(raw)) return void setError(t("stockInvalid"));
    setPending(true);
    setError(null);
    const { data, error } = await apiSend<SellerProductDetail>("POST", `/api/seller/variants/${variant.id}/stock`, {
      mode,
      quantity: Number(raw),
      note: String(form.get("note") ?? "").trim() || undefined,
    });
    setPending(false);
    if (error) return void setError(te(errorKey(error.code)));
    onDone(data);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" data-testid="stock-form">
      <DialogHeader>
        <DialogTitle>{t("adjustStockFor", { sku: variant.sku })}</DialogTitle>
        <DialogDescription>{t("stockNow", { onHand: variant.onHand, reserved: variant.reserved })}</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">{t("stockMode")}</span>
          <select name="mode" className={selectClass} defaultValue="set" data-testid="stock-mode">
            <option value="set">{t("stockSet")}</option>
            <option value="add">{t("stockAdd")}</option>
          </select>
        </label>
        <Field label={t("quantity")} name="quantity" inputMode="numeric" required defaultValue={String(variant.onHand)} />
      </div>
      <Field label={t("note")} name="note" maxLength={200} />
      <FormError message={error} />
      <DialogFooter>
        <button type="button" className={secondaryButton} onClick={onCancel}>
          {t("cancel")}
        </button>
        <button type="submit" className={primaryButton} disabled={pending} data-testid="stock-save">
          {pending ? t("saving") : t("save")}
        </button>
      </DialogFooter>
    </form>
  );
}
