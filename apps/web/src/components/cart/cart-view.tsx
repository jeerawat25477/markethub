"use client";

import { AlertTriangle, Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import type { CartDto, CartLine } from "@repo/contracts";
import { Price } from "@/components/catalog/price";
import { ProductImage } from "@/components/catalog/product-image";
import { Link } from "@/i18n/navigation";
import { cartUnits, optionsLabel } from "@/lib/cart";
import { money } from "@/lib/catalog";
import { apiSend } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import { useStartCheckout } from "@/components/checkout/use-start-checkout";
import { attemptOf, CouponBox } from "@/components/coupons/coupon-box";
import { useCart } from "./cart-provider";

const iconButton =
  "grid size-8 place-items-center rounded-md border bg-surface hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40";

/** Cart grouped by store, with server-computed totals. Every change re-reads the cart from the API. */
export function CartView({ initial }: { initial: CartDto }) {
  const t = useTranslations("Cart");
  const locale = useLocale();
  const { setCount } = useCart();
  const [cart, setCart] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);

  async function run(key: string, call: () => ReturnType<typeof apiSend<CartDto>>, done?: () => void) {
    setBusy(key);
    const res = await call();
    setBusy(null);
    if (!res.data) {
      const code = res.error.code;
      toast.error(code === "out_of_stock" || code === "unavailable" || code === "not_found" ? t(`errors.${code}`) : t("updateFailed"));
      return;
    }
    setCart(res.data);
    setCount(cartUnits(res.data));
    done?.();
  }

  const setQuantity = (line: CartLine, quantity: number) =>
    run(line.variantId, () => apiSend<CartDto>("PATCH", `/api/cart/items/${line.variantId}`, { quantity }));
  const remove = (line: CartLine) =>
    run(line.variantId, () => apiSend<CartDto>("DELETE", `/api/cart/items/${line.variantId}`), () => toast.success(t("removed", { title: line.title })));
  const acknowledge = () => run("ack", () => apiSend<CartDto>("POST", "/api/cart/acknowledge"));

  if (!cart.groups.length) {
    return (
      <div className="rounded-lg border bg-surface p-8 text-center" data-testid="cart-empty">
        <ShoppingCart className="mx-auto size-10 text-muted-foreground" aria-hidden />
        <h2 className="mt-3 text-lg font-semibold">{t("empty")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("emptyBody")}</p>
        <Link href="/" className="mt-4 inline-block rounded-full bg-cta px-5 py-2 text-sm font-semibold text-cta-foreground hover:bg-cta-hover">
          {t("startShopping")}
        </Link>
      </div>
    );
  }

  const priceChanged = cart.groups.some((g) => g.lines.some((l) => l.previousPrice));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem] lg:items-start">
      <div className="space-y-4">
        {cart.hasIssues && (
          <div role="status" className="flex gap-3 rounded-lg border border-deal/40 bg-deal/5 p-3 text-sm" data-testid="cart-issues">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-deal" aria-hidden />
            <div className="flex-1">
              <p className="font-semibold">{t("issuesTitle")}</p>
              <p className="text-muted-foreground">{t("issuesBody")}</p>
            </div>
            {priceChanged && (
              <button
                type="button"
                onClick={acknowledge}
                disabled={busy === "ack"}
                className="h-9 shrink-0 self-center rounded-full border bg-surface px-3 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
              >
                {t("acknowledge")}
              </button>
            )}
          </div>
        )}
        {cart.groups.map((group) => (
          <section key={group.store.slug} aria-labelledby={`store-${group.store.slug}`} className="rounded-lg border bg-surface" data-testid="cart-group">
            <h2 id={`store-${group.store.slug}`} className="border-b px-4 py-2 text-sm font-semibold">
              {t("soldBy", { name: group.store.name })}
            </h2>
            <ul className="divide-y">
              {group.lines.map((line) => (
                <li
                  key={line.variantId}
                  data-testid="cart-line"
                  data-availability={line.availability}
                  aria-busy={busy === line.variantId || undefined}
                  className={cn("flex gap-3 p-4", busy === line.variantId && "opacity-60")}
                >
                  <Link href={`/p/${line.productSlug}?variant=${encodeURIComponent(line.sku)}`} className="shrink-0" tabIndex={-1} aria-hidden>
                    {line.image ? (
                      <ProductImage src={line.image.url} alt="" width={96} height={96} className="size-20 rounded-md bg-muted object-contain sm:size-24" />
                    ) : (
                      <span className="block size-20 rounded-md bg-muted sm:size-24" />
                    )}
                  </Link>
                  <div className="min-w-0 flex-1 space-y-1">
                    <Link href={`/p/${line.productSlug}?variant=${encodeURIComponent(line.sku)}`} className="line-clamp-2 text-sm font-medium hover:underline">
                      {line.title}
                    </Link>
                    {line.options.length > 0 && <p className="text-xs text-muted-foreground">{optionsLabel(line.options, locale)}</p>}
                    <Price price={line.unitPrice} compareAt={line.compareAt} />
                    <LineNotice line={line} />
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      {line.maxQuantity > 0 && (
                        <div className="flex items-center gap-1" role="group" aria-label={t("quantityOf", { title: line.title })}>
                          <button
                            type="button"
                            className={iconButton}
                            aria-label={t("decrease", { title: line.title })}
                            disabled={busy !== null || line.quantity <= 1}
                            onClick={() => setQuantity(line, Math.min(line.quantity, line.maxQuantity) - 1 || 1)}
                          >
                            <Minus className="size-4" aria-hidden />
                          </button>
                          <span className="w-8 text-center text-sm font-semibold" data-testid="line-quantity" aria-live="polite">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            className={iconButton}
                            aria-label={t("increase", { title: line.title })}
                            disabled={busy !== null || line.quantity >= line.maxQuantity}
                            onClick={() => setQuantity(line, line.quantity + 1)}
                          >
                            <Plus className="size-4" aria-hidden />
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => remove(line)}
                        disabled={busy !== null}
                        aria-label={t("removeLabel", { title: line.title })}
                        className="flex items-center gap-1 rounded-sm text-sm text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <Trash2 className="size-4" aria-hidden />
                        {t("remove")}
                      </button>
                    </div>
                  </div>
                  <p className="hidden shrink-0 text-right text-sm font-semibold sm:block" data-testid="line-total">
                    <span className="sr-only">{t("lineTotal")} </span>
                    {money(line.lineTotal, locale)}
                  </p>
                </li>
              ))}
            </ul>
            <div className="border-t p-4">
              <CouponBox
                storeName={group.store.name}
                coupon={group.coupon}
                disabled={busy !== null}
                onApply={async (code) => {
                  const res = await apiSend<CartDto>("PUT", "/api/cart/coupons", { storeId: group.storeId, code });
                  if (res.data) setCart(res.data);
                  return attemptOf(res);
                }}
                onRemove={async () => {
                  const res = await apiSend<CartDto>("DELETE", `/api/cart/coupons/${group.storeId}`);
                  if (res.data) setCart(res.data);
                  else toast.error(t("updateFailed"));
                }}
              />
            </div>
          </section>
        ))}
      </div>

      <aside aria-labelledby="cart-summary" className="rounded-lg border bg-surface p-4 lg:sticky lg:top-4" data-testid="cart-summary">
        <h2 id="cart-summary" className="text-base font-semibold">
          {t("summary")}
        </h2>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between">
            <dt>
              {t("subtotal")} ({t("items", { count: cart.summary.itemCount })})
            </dt>
            <dd data-testid="summary-subtotal">{money(cart.summary.subtotal, locale)}</dd>
          </div>
          {cart.summary.discount.amount > 0 && (
            <div className="flex justify-between text-deal">
              <dt>{t("discount")}</dt>
              <dd data-testid="summary-discount">−{money(cart.summary.discount, locale)}</dd>
            </div>
          )}
          {cart.summary.coupon.amount > 0 && (
            <div className="flex justify-between text-deal">
              <dt>{t("coupon")}</dt>
              <dd data-testid="summary-coupon">−{money(cart.summary.coupon, locale)}</dd>
            </div>
          )}
          <div className="flex justify-between border-t pt-2 text-base font-semibold">
            <dt>{t("total")}</dt>
            <dd data-testid="summary-total" data-amount={cart.summary.total.amount} className="text-price">
              {money(cart.summary.total, locale)}
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-muted-foreground">{t("totalNote")}</p>
        <CheckoutButton blocked={cart.hasIssues || cart.summary.itemCount === 0} />
      </aside>
    </div>
  );
}

/** Goes to checkout (guests sign in first). Disabled while a line needs attention. */
function CheckoutButton({ blocked }: { blocked: boolean }) {
  const t = useTranslations("Cart");
  const { start, starting, ready } = useStartCheckout();
  return (
    <div className="mt-4 space-y-2">
      <button
        type="button"
        data-testid="checkout"
        disabled={!ready || blocked || starting}
        aria-describedby={blocked ? "checkout-blocked" : undefined}
        onClick={async () => {
          if (!(await start({ source: "cart" }))) toast.error(t("checkoutFailed"));
        }}
        className="h-11 w-full rounded-full bg-cta px-4 text-sm font-semibold text-cta-foreground hover:bg-cta-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
      >
        {starting ? t("checkoutStarting") : t("checkout")}
      </button>
      {blocked && (
        <p id="checkout-blocked" className="text-center text-xs text-muted-foreground">
          {t("checkoutBlocked")}
        </p>
      )}
    </div>
  );
}

function LineNotice({ line }: { line: CartLine }) {
  const t = useTranslations("Cart");
  const locale = useLocale();
  const notes: string[] = [];
  if (line.previousPrice) notes.push(t("priceChanged", { from: money(line.previousPrice, locale), to: money(line.unitPrice, locale) }));
  if (line.availability === "insufficient") notes.push(t("insufficient", { count: line.maxQuantity }));
  if (line.availability === "out_of_stock") notes.push(t("outOfStock"));
  if (line.availability === "unavailable") notes.push(t("unavailable"));
  if (!notes.length) return null;
  return (
    <ul className="space-y-0.5 text-xs font-medium text-deal" data-testid="line-notice">
      {notes.map((n) => (
        <li key={n}>{n}</li>
      ))}
    </ul>
  );
}
