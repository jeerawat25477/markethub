"use client";

import { Heart } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { MAX_CART_LINE_QUANTITY, type AddToCartResponse, type VariantDto, type WishlistIds } from "@repo/contracts";
import { useCart } from "@/components/cart/cart-provider";
import { useStartCheckout } from "@/components/checkout/use-start-checkout";
import { getPathname } from "@/i18n/navigation";
import { useSession } from "@/lib/auth-client";
import { cartUnits, signInHere } from "@/lib/cart";
import { apiSend } from "@/lib/client-api";
import { cn } from "@/lib/utils";

const ctaClass =
  "h-11 w-full rounded-full bg-cta px-4 text-sm font-semibold text-cta-foreground hover:bg-cta-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60";

/**
 * Quantity + Add to Cart + wishlist heart for the chosen variant. The parent keys it
 * by variant id, so switching variant starts again at quantity 1.
 */
export function BuyBox({ variant }: { variant: VariantDto }) {
  const t = useTranslations("Product");
  const locale = useLocale();
  const router = useRouter();
  const { setCount } = useCart();
  const quantityId = useId();
  const max = Math.min(MAX_CART_LINE_QUANTITY, Math.max(0, variant.available));
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const soldOut = max === 0;
  const cartPath = getPathname({ href: "/cart", locale });
  const { start, starting, ready } = useStartCheckout();

  async function buyNow() {
    if (!(await start({ source: "buy_now", variantId: variant.id, quantity }))) toast.error(t("buyNowFailed"));
  }

  async function addToCart() {
    setAdding(true);
    const res = await apiSend<AddToCartResponse>("POST", "/api/cart/items", { variantId: variant.id, quantity });
    setAdding(false);
    if (!res.data) {
      toast.error(res.error.code === "out_of_stock" ? t("soldOutCannotAdd") : t("addFailed"));
      return;
    }
    setCount(cartUnits(res.data.cart));
    const view = { label: t("viewCart"), onClick: () => router.push(cartPath) };
    if (res.data.added === 0) toast.info(t("alreadyFull"), { action: view });
    else if (res.data.capped) toast.success(t("addedCapped", { added: res.data.added, max }), { action: view });
    else toast.success(t("added"), { action: view });
  }

  return (
    <div className="mt-4 space-y-3 border-t pt-4">
      {!soldOut && (
        <div className="flex items-center gap-3">
          <label htmlFor={quantityId} className="text-sm font-medium">
            {t("quantity")}
          </label>
          <select
            id={quantityId}
            data-testid="quantity"
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
            className="h-9 rounded-md border bg-surface px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
          >
            {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
      )}
      <button type="button" onClick={addToCart} disabled={soldOut || adding} aria-busy={adding || undefined} className={ctaClass} data-testid="add-to-cart">
        {soldOut ? t("soldOutCannotAdd") : adding ? t("adding") : t("addToCart")}
      </button>
      {!soldOut && (
        <button
          type="button"
          onClick={buyNow}
          disabled={!ready || starting}
          aria-busy={starting || undefined}
          data-testid="buy-now"
          className="h-11 w-full rounded-full bg-buy px-4 text-sm font-semibold text-buy-foreground hover:bg-buy-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
        >
          {t("buyNow")}
        </button>
      )}
      <WishlistButton variantId={variant.id} />
    </div>
  );
}

/** Heart toggle. Guests are sent to sign in and brought back to this product. */
function WishlistButton({ variantId }: { variantId: string }) {
  const t = useTranslations("Product");
  const locale = useLocale();
  const router = useRouter();
  const { data, isPending } = useSession();
  const userId = data?.user.id ?? null;
  const [ids, setIds] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    void apiSend<WishlistIds>("GET", "/api/wishlist/ids").then((res) => {
      if (live && res.data) setIds(res.data.variantIds);
    });
    return () => {
      live = false;
    };
  }, [userId]);

  const saved = Boolean(userId && ids?.includes(variantId));

  async function toggle() {
    if (!userId) {
      router.push(signInHere(getPathname({ href: "/sign-in", locale })));
      return;
    }
    setBusy(true);
    const res = await apiSend<WishlistIds>(saved ? "DELETE" : "PUT", `/api/wishlist/items/${variantId}`);
    setBusy(false);
    if (!res.data) {
      toast.error(t("addFailed"));
      return;
    }
    setIds(res.data.variantIds);
    toast.success(saved ? t("wishlistRemoved") : t("wishlistAdded"));
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={isPending || busy}
      aria-pressed={saved}
      data-testid="wishlist-toggle"
      className="flex h-10 w-full items-center justify-center gap-2 rounded-full border bg-surface text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
    >
      <Heart className={cn("size-4", saved && "fill-deal text-deal")} aria-hidden />
      {saved ? t("wishlistRemove") : t("wishlistAdd")}
    </button>
  );
}
