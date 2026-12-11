"use client";

import { ShoppingCart } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCart } from "@/components/cart/cart-provider";
import { Link } from "@/i18n/navigation";

/** Header cart entry with a live item count. */
export function CartLink() {
  const t = useTranslations("Header");
  const { count } = useCart();
  const shown = count ?? 0;
  return (
    <Link
      href="/cart"
      data-testid="cart-link"
      className="relative flex items-end gap-1 rounded-sm px-1 py-1 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta"
    >
      <span className="relative">
        <ShoppingCart className="size-7" aria-hidden />
        <span
          data-testid="cart-count"
          aria-hidden
          className="absolute -top-1.5 left-1/2 min-w-5 -translate-x-1/2 rounded-full bg-cta px-1 text-center text-xs leading-5 font-bold text-cta-foreground"
        >
          {count === null ? "" : shown > 99 ? "99+" : shown}
        </span>
      </span>
      {/* The name comes from this text, so it always contains what is shown (WCAG 2.5.3) */}
      <span className="sr-only sm:not-sr-only">{t("cart")}</span>
      <span className="sr-only">{t("cartItems", { count: shown })}</span>
    </Link>
  );
}
