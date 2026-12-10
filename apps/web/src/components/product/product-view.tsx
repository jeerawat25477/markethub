"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import type { ProductDetail, VariantDto } from "@repo/contracts";
import { DealCountdown } from "@/components/catalog/deal-countdown";
import { Price } from "@/components/catalog/price";
import { Rating } from "@/components/catalog/rating";
import { Link, usePathname } from "@/i18n/navigation";
import { pickName } from "@/lib/catalog";
import { recordRecentlyViewed } from "@/lib/recently-viewed";
import { cn } from "@/lib/utils";
import { Gallery } from "./gallery";

type Selection = Record<string, string>;

const matches = (v: VariantDto, sel: Selection) => Object.entries(sel).every(([k, val]) => v.options[k] === val);

/**
 * Gallery + variant picker + buy box. The chosen variant is mirrored to
 * ?variant=<sku> so a link or reload keeps it.
 */
export function ProductView({ product, initialSku }: { product: ProductDetail; initialSku?: string }) {
  const t = useTranslations("Product");
  const locale = useLocale();
  const pathname = usePathname();

  const initial =
    product.variants.find((v) => v.sku === initialSku) ??
    product.variants.find((v) => v.isDefault && v.available > 0) ??
    product.variants.find((v) => v.available > 0) ??
    product.variants[0]!;
  const [selection, setSelection] = useState<Selection>(initial.options);
  const variant = useMemo(
    () => product.variants.find((v) => matches(v, selection)) ?? initial,
    [product.variants, selection, initial],
  );
  const [imageIndex, setImageIndex] = useState(initial.imageIndex ?? 0);

  useEffect(() => recordRecentlyViewed(product.id), [product.id]);

  function choose(code: string, value: string) {
    const wanted = { ...selection, [code]: value };
    // Keep the other choices if that combination exists; otherwise pick the closest variant that does
    const next =
      product.variants.find((v) => matches(v, wanted)) ??
      product.variants.find((v) => v.options[code] === value && v.available > 0) ??
      product.variants.find((v) => v.options[code] === value);
    if (!next) return;
    setSelection(next.options);
    if (next.imageIndex !== null) setImageIndex(next.imageIndex);
    // Shallow URL update: no server round trip, but shareable and reload-safe
    const locPrefix = locale === "th" ? "" : `/${locale}`;
    window.history.replaceState(null, "", `${locPrefix}${pathname}?variant=${encodeURIComponent(next.sku)}`);
  }

  /** State of one option button, given the other current choices. */
  function optionState(code: string, value: string): "ok" | "soldout" | "none" {
    const candidates = product.variants.filter((v) => v.options[code] === value && matches(v, { ...selection, [code]: value }));
    if (!candidates.length) return "none";
    return candidates.some((v) => v.available > 0) ? "ok" : "soldout";
  }

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,3fr)]">
      <Gallery images={product.images} index={imageIndex} onIndexChange={setImageIndex} title={product.title} />

      <div className="flex flex-col gap-3">
        <h1 className="text-xl leading-snug font-semibold sm:text-2xl">{product.title}</h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {product.brand && (
            <Link href={`/search?brand=${product.brand.slug}`} className="text-primary-foreground underline-offset-4 hover:underline">
              {t("brand")}: {product.brand.name}
            </Link>
          )}
          <Rating average={product.rating.average} count={product.rating.count} className="text-sm" />
          {product.soldCount > 0 && <span className="text-muted-foreground">{t("sold", { count: product.soldCount })}</span>}
        </div>
        <hr />
        <Price price={variant.price} compareAt={variant.compareAt} size="lg" />
        {variant.dealEndsAt && <DealCountdown endsAt={variant.dealEndsAt} className="text-sm font-medium text-deal" />}

        {product.axes.map((axis) => (
          <fieldset key={axis.code} className="mt-2">
            <legend className="mb-2 text-sm">
              {t("choose", { axis: pickName(axis.name, locale) })}:{" "}
              <span className="font-semibold">{variant.options[axis.code]}</span>
            </legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={pickName(axis.name, locale)}>
              {axis.values.map((value) => {
                const state = optionState(axis.code, value);
                const checked = variant.options[axis.code] === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    aria-label={state === "soldout" ? t("soldOutOption", { value }) : state === "none" ? t("unavailable", { value }) : value}
                    data-option={`${axis.code}:${value}`}
                    onClick={() => choose(axis.code, value)}
                    className={cn(
                      "min-w-12 rounded-md border bg-surface px-3 py-1.5 text-sm transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta",
                      checked && "border-2 border-foreground font-semibold",
                      state !== "ok" && "text-muted-foreground line-through decoration-1",
                    )}
                  >
                    {value}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}

        <section aria-labelledby="desc-title" className="mt-4">
          <h2 id="desc-title" className="mb-1 font-semibold">
            {t("description")}
          </h2>
          <p className="text-sm whitespace-pre-line text-foreground/90">{product.description}</p>
        </section>
      </div>

      <aside aria-label={t("soldBy")} className="h-fit rounded-lg border bg-surface p-4 md:col-span-2 lg:col-span-1">
        <Price price={variant.price} compareAt={variant.compareAt} />
        <p className="mt-1 text-xs text-muted-foreground">{t("shippingNote")}</p>
        <p
          data-testid="stock"
          data-available={variant.available}
          className={cn("mt-3 text-base font-semibold", variant.available === 0 ? "text-deal" : variant.lowStock ? "text-deal" : "text-success")}
        >
          {variant.available === 0 ? t("outOfStock") : variant.lowStock ? t("lowStock", { count: variant.available }) : t("inStock")}
        </p>
        <dl className="mt-3 space-y-1 text-sm">
          <div className="flex gap-2">
            <dt className="text-muted-foreground">{t("soldBy")}</dt>
            <dd className="font-medium">{product.store.name}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-muted-foreground">{t("sku")}</dt>
            <dd data-testid="sku" className="font-mono text-xs leading-5">
              {variant.sku}
            </dd>
          </div>
        </dl>
        {/* Cart and checkout arrive in Phase 3; no button until it does something */}
        <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">{t("cartComing")}</p>
      </aside>
    </div>
  );
}
