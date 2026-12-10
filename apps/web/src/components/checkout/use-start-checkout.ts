"use client";

import { useLocale } from "next-intl";
import { useRouter as useNextRouter } from "next/navigation";
import { useState } from "react";
import type { CheckoutCreated, CreateCheckoutBody } from "@repo/contracts";
import { getPathname, useRouter } from "@/i18n/navigation";
import { signInHere } from "@/lib/cart";
import { apiSend } from "@/lib/client-api";
import { useHydrated } from "@/lib/use-hydrated";

/**
 * Starts checkout for the cart or one variant (Buy Now). The API decides who is signed in:
 * a 401 sends a guest to sign in and back here (their cart is merged on sign-in).
 * `ready` is false until React runs the page, so an early click is never lost.
 * Returns false when it failed.
 */
export function useStartCheckout() {
  const locale = useLocale();
  const router = useRouter();
  const nextRouter = useNextRouter();
  const ready = useHydrated();
  const [starting, setStarting] = useState(false);

  async function start(body: CreateCheckoutBody): Promise<boolean> {
    setStarting(true);
    const res = await apiSend<CheckoutCreated>("POST", "/api/checkout/sessions", body);
    if (res.data) {
      router.push(`/checkout/${res.data.id}`);
      return true;
    }
    setStarting(false);
    if (res.error.status === 401) {
      nextRouter.push(signInHere(getPathname({ href: "/sign-in", locale })));
      return true;
    }
    return false;
  }

  return { start, starting, ready };
}
