"use client";

import { useEffect } from "react";
import { useCart } from "@/components/cart/cart-provider";
import { useRouter } from "@/i18n/navigation";

/**
 * While a just-paid order still shows "awaiting payment" (the webhook is on its way),
 * re-renders the page every 1.5 s for up to a minute. Once it shows paid, the header's cart
 * count is fetched again: the payment took the bought items out of the cart on the server.
 */
export function OrderRefresher({ active, paid }: { active: boolean; paid: boolean }) {
  const router = useRouter();
  const { refresh: refreshCart } = useCart();
  useEffect(() => {
    if (!active) return;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (tries > 40) clearInterval(timer);
      else router.refresh();
    }, 1500);
    return () => clearInterval(timer);
  }, [active, router]);
  useEffect(() => {
    if (paid) void refreshCart();
  }, [paid, refreshCart]);
  return null;
}
