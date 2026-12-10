"use client";

import { Heart, ShoppingCart, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import type { CartCount, WishlistDto, WishlistIds, WishlistItem } from "@repo/contracts";
import { useCart } from "@/components/cart/cart-provider";
import { Price } from "@/components/catalog/price";
import { ProductImage } from "@/components/catalog/product-image";
import { Link } from "@/i18n/navigation";
import { optionsLabel } from "@/lib/cart";
import { apiSend } from "@/lib/client-api";

export function WishlistView({ initial }: { initial: WishlistDto["items"] }) {
  const t = useTranslations("Wishlist");
  const tc = useTranslations("Cart");
  const locale = useLocale();
  const { setCount } = useCart();
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);

  const drop = (variantId: string) => setItems((list) => list.filter((i) => i.variantId !== variantId));

  async function moveToCart(item: WishlistItem) {
    setBusy(item.variantId);
    const res = await apiSend<CartCount>("POST", `/api/wishlist/items/${item.variantId}/move-to-cart`);
    setBusy(null);
    if (!res.data) {
      const code = res.error.code;
      toast.error(code === "out_of_stock" || code === "unavailable" || code === "not_found" ? tc(`errors.${code}`) : tc("updateFailed"));
      return;
    }
    setCount(res.data.count);
    drop(item.variantId);
    toast.success(t("moved", { title: item.title }));
  }

  async function remove(item: WishlistItem) {
    setBusy(item.variantId);
    const res = await apiSend<WishlistIds>("DELETE", `/api/wishlist/items/${item.variantId}`);
    setBusy(null);
    if (!res.data) {
      toast.error(tc("updateFailed"));
      return;
    }
    drop(item.variantId);
  }

  return (
    <section aria-labelledby="wishlist-title" className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 id="wishlist-title" className="text-2xl font-semibold">
          {t("title")}
        </h1>
        <p className="text-sm text-muted-foreground" data-testid="wishlist-count">
          {t("count", { count: items.length })}
        </p>
      </div>
      {!items.length ? (
        <div className="rounded-lg border bg-surface p-8 text-center" data-testid="wishlist-empty">
          <Heart className="mx-auto size-10 text-muted-foreground" aria-hidden />
          <h2 className="mt-3 font-semibold">{t("empty")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("emptyBody")}</p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((item) => {
            const href = `/p/${item.productSlug}`;
            return (
              <li key={item.variantId} data-testid="wishlist-item" aria-busy={busy === item.variantId || undefined} className="flex gap-3 rounded-lg border bg-surface p-3">
                <Link href={href} className="shrink-0" tabIndex={-1} aria-hidden>
                  {item.image ? (
                    <ProductImage src={item.image.url} alt="" width={96} height={96} className="size-20 rounded-md bg-muted object-contain" />
                  ) : (
                    <span className="block size-20 rounded-md bg-muted" />
                  )}
                </Link>
                <div className="min-w-0 flex-1 space-y-1">
                  <Link href={href} className="line-clamp-2 text-sm font-medium hover:underline">
                    {item.title}
                  </Link>
                  {item.options.length > 0 && <p className="text-xs text-muted-foreground">{optionsLabel(item.options, locale)}</p>}
                  <Price price={item.price} compareAt={item.compareAt} />
                  {item.availability !== "ok" && item.availability !== "insufficient" && (
                    <p className="text-xs font-medium text-deal">{item.availability === "out_of_stock" ? t("outOfStock") : t("unavailable")}</p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => moveToCart(item)}
                      disabled={busy !== null || item.availability === "out_of_stock" || item.availability === "unavailable"}
                      className="flex h-8 items-center gap-1 rounded-full bg-cta px-3 text-xs font-semibold text-cta-foreground hover:bg-cta-hover focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                    >
                      <ShoppingCart className="size-3.5" aria-hidden />
                      {t("moveToCart")}
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(item)}
                      disabled={busy !== null}
                      aria-label={t("removeLabel", { title: item.title })}
                      className="flex h-8 items-center gap-1 rounded-full border px-3 text-xs hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                      {t("remove")}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
