"use client";

import { AlertTriangle, MapPin, Truck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import type { CheckoutDto, PlaceOrderResponse, ShippingCode, UpdateCheckoutBody } from "@repo/contracts";
import { ProductImage } from "@/components/catalog/product-image";
import { attemptOf, CouponBox } from "@/components/coupons/coupon-box";
import { Link } from "@/i18n/navigation";
import { formatArea } from "@/lib/address";
import { optionsLabel } from "@/lib/cart";
import { money } from "@/lib/catalog";
import { apiSend, safeRedirectUrl } from "@/lib/client-api";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";

const ERROR_CODES = [
  "out_of_stock",
  "blocked",
  "session_closed",
  "too_many_orders",
  "request_in_progress",
  "coupon_unavailable",
  "coupon_per_user_limit",
] as const;

/**
 * Address, delivery per store, items and totals, all from the API's quote. "Place order"
 * sends one Idempotency-Key per page view, so a double click or retry makes one order.
 */
export function CheckoutView({ initial }: { initial: CheckoutDto }) {
  const t = useTranslations("Checkout");
  const locale = useLocale();
  const [checkout, setCheckout] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const ready = useHydrated();

  async function update(change: UpdateCheckoutBody) {
    setSaving(true);
    const res = await apiSend<CheckoutDto>("PATCH", `/api/checkout/sessions/${checkout.id}`, change);
    setSaving(false);
    if (res.data) setCheckout(res.data);
    else toast.error(t("errors.generic"));
  }

  async function placeOrder() {
    setPlacing(true);
    const res = await apiSend<PlaceOrderResponse>("POST", "/api/orders", { sessionId: checkout.id }, { "idempotency-key": idempotencyKey });
    const target = res.data ? safeRedirectUrl(res.data.paymentUrl) : null;
    if (target) {
      window.location.assign(target); // the payment page belongs to the provider
      return;
    }
    setPlacing(false);
    const code = res.error?.code;
    toast.error(code && (ERROR_CODES as readonly string[]).includes(code) ? t(`errors.${code as (typeof ERROR_CODES)[number]}`) : t("errors.generic"));
    // Show what changed (stock, prices) by re-reading the quote
    const fresh = await apiSend<CheckoutDto>("GET", `/api/checkout/sessions/${checkout.id}`);
    if (fresh.data) setCheckout(fresh.data);
  }

  const blocked = checkout.blockers.length > 0;
  const manageHref = { pathname: "/account/addresses", query: { next: `/checkout/${checkout.id}` } };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
      <div className="space-y-4">
        {blocked && (
          <div role="alert" className="rounded-lg border border-deal/40 bg-surface p-4" data-testid="checkout-blockers">
            <ul className="space-y-1 text-sm">
              {checkout.blockers.map((b) => (
                <li key={b} className="flex gap-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-deal" aria-hidden />
                  {t(`blockers.${b}`)}
                </li>
              ))}
            </ul>
            {(checkout.blockers.includes("price_changed") || checkout.blockers.includes("stock")) && checkout.source === "cart" && (
              <Link href="/cart" className="mt-2 inline-block text-sm font-medium underline underline-offset-4 hover:no-underline">
                {t("backToCart")}
              </Link>
            )}
          </div>
        )}

        <section aria-labelledby="checkout-address" className="rounded-lg border bg-surface p-4">
          <h2 id="checkout-address" className="flex items-center gap-2 text-base font-semibold">
            <MapPin className="size-4" aria-hidden /> {t("addressTitle")}
          </h2>
          {checkout.addresses.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">{t("noAddress")}</p>
          ) : (
            <fieldset className="mt-3 space-y-2" disabled={saving || placing}>
              <legend className="sr-only">{t("addressTitle")}</legend>
              {checkout.addresses.map((a) => (
                <label
                  key={a.id}
                  className={cn(
                    "flex cursor-pointer gap-3 rounded-md border p-3 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring",
                    checkout.address?.id === a.id && "border-cta bg-cta/10",
                  )}
                  data-testid="address-option"
                >
                  <input
                    type="radio"
                    name="address"
                    className="mt-1 accent-[var(--mh-header)]"
                    checked={checkout.address?.id === a.id}
                    onChange={() => update({ addressId: a.id })}
                  />
                  <span>
                    <span className="font-semibold">{a.recipientName}</span> · {a.phone}
                    <br />
                    {a.line1}
                    {a.line2 ? ` ${a.line2}` : ""} {formatArea(a.area, locale)}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <Link href={manageHref} className="mt-3 inline-block text-sm font-medium underline underline-offset-4 hover:no-underline" data-testid="manage-addresses">
            {t("manageAddresses")}
          </Link>
        </section>

        {checkout.groups.map((g) => (
          <section key={g.storeId} aria-labelledby={`store-${g.storeId}`} className="rounded-lg border bg-surface p-4" data-testid="checkout-group">
            <h2 id={`store-${g.storeId}`} className="text-base font-semibold">
              {t("store", { name: g.store.name })}
            </h2>
            <ul className="mt-3 divide-y">
              {g.lines.map((l) => (
                <li key={l.variantId} className="flex gap-3 py-3 text-sm" data-testid="checkout-line">
                  <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-muted">
                    {l.image && <ProductImage src={l.image.url} alt={l.image.alt} fill sizes="64px" className="object-contain" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 font-medium">{l.title}</p>
                    {l.options.length > 0 && <p className="text-muted-foreground">{optionsLabel(l.options, locale)}</p>}
                    <p className="text-muted-foreground">{t("quantity", { count: l.quantity })}</p>
                  </div>
                  <p className="shrink-0 font-semibold">{money(l.lineTotal, locale)}</p>
                </li>
              ))}
            </ul>
            <fieldset className="mt-3 border-t pt-3" disabled={saving || placing}>
              <legend className="flex items-center gap-2 text-sm font-semibold">
                <Truck className="size-4" aria-hidden /> {t("shippingTitle")}
              </legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {g.shippingOptions.map((o) => (
                  <label
                    key={o.code}
                    className={cn(
                      "flex cursor-pointer gap-3 rounded-md border p-3 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring",
                      g.shippingCode === o.code && "border-cta bg-cta/10",
                    )}
                    data-testid={`shipping-${o.code}`}
                  >
                    <input
                      type="radio"
                      name={`shipping-${g.storeId}`}
                      className="mt-1 accent-[var(--mh-header)]"
                      checked={g.shippingCode === o.code}
                      onChange={() => update({ shipping: { storeId: g.storeId, code: o.code as ShippingCode } })}
                    />
                    <span className="flex-1">
                      <span className="flex justify-between gap-2 font-medium">
                        {locale === "en" ? o.name.en : o.name.th}
                        <span>{o.fee.amount === 0 ? t("free") : money(o.fee, locale)}</span>
                      </span>
                      <span className="text-muted-foreground">{t("eta", { min: o.etaDaysMin, max: o.etaDaysMax })}</span>
                      {o.freeThreshold && o.fee.amount > 0 && (
                        <span className="block text-xs text-muted-foreground">{t("freeOver", { amount: money(o.freeThreshold, locale) })}</span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mt-3 border-t pt-3">
              <CouponBox
                storeName={g.store.name}
                coupon={g.coupon}
                disabled={saving || placing}
                onApply={async (code) => {
                  const res = await apiSend<CheckoutDto>("PATCH", `/api/checkout/sessions/${checkout.id}`, { coupon: { storeId: g.storeId, code } });
                  if (res.data) setCheckout(res.data);
                  return attemptOf(res);
                }}
                onRemove={() => update({ coupon: { storeId: g.storeId, code: null } })}
              />
            </div>
          </section>
        ))}
      </div>

      <aside aria-labelledby="checkout-summary" className="rounded-lg border bg-surface p-4 lg:sticky lg:top-4" data-testid="checkout-summary">
        <h2 id="checkout-summary" className="text-base font-semibold">
          {t("summary")}
        </h2>
        <dl className="mt-3 space-y-2 text-sm">
          <Row label={t("subtotal")} value={money(checkout.totals.subtotal, locale)} testId="checkout-subtotal" />
          {checkout.totals.discount.amount - checkout.totals.coupon.amount > 0 && (
            <Row
              label={t("discount")}
              value={`−${money({ amount: checkout.totals.discount.amount - checkout.totals.coupon.amount, currency: "THB" }, locale)}`}
              className="text-deal"
              testId="checkout-discount"
            />
          )}
          {checkout.totals.coupon.amount > 0 && (
            <Row label={t("coupon")} value={`−${money(checkout.totals.coupon, locale)}`} className="text-deal" testId="checkout-coupon" amount={checkout.totals.coupon.amount} />
          )}
          <Row
            label={t("shipping")}
            value={checkout.totals.shipping.amount === 0 ? t("free") : money(checkout.totals.shipping, locale)}
            testId="checkout-shipping"
            amount={checkout.totals.shipping.amount}
          />
          <div className="flex justify-between border-t pt-2 text-base font-semibold">
            <dt>{t("total")}</dt>
            <dd data-testid="checkout-total" data-amount={checkout.totals.total.amount} className="text-price">
              {money(checkout.totals.total, locale)}
            </dd>
          </div>
        </dl>
        <p className="mt-1 text-xs text-muted-foreground" data-testid="checkout-vat">
          {t("vatIncluded", { amount: money(checkout.totals.vat, locale) })}
        </p>
        <button
          type="button"
          onClick={placeOrder}
          disabled={!ready || blocked || saving || placing}
          aria-busy={placing || undefined}
          data-testid="place-order"
          className="mt-4 h-11 w-full rounded-full bg-cta px-4 text-sm font-semibold text-cta-foreground hover:bg-cta-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
        >
          {placing ? t("placing") : t("placeOrder")}
        </button>
        <p className="mt-2 text-xs text-muted-foreground">{t("reserveNote")}</p>
      </aside>
    </div>
  );
}

function Row({ label, value, className, testId, amount }: { label: string; value: string; className?: string; testId: string; amount?: number }) {
  return (
    <div className={cn("flex justify-between", className)}>
      <dt>{label}</dt>
      <dd data-testid={testId} data-amount={amount}>
        {value}
      </dd>
    </div>
  );
}
