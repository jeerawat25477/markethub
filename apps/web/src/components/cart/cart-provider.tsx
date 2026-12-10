"use client";

import { createContext, use, useCallback, useEffect, useMemo, useState } from "react";
import type { CartCount } from "@repo/contracts";
import { useSession } from "@/lib/auth-client";
import { apiSend } from "@/lib/client-api";

type CartState = {
  /** Units in the cart; null until the first answer arrives. */
  count: number | null;
  setCount: (count: number) => void;
  refresh: () => Promise<void>;
};

const CartContext = createContext<CartState | null>(null);

/**
 * Holds the header badge count. Loaded in the browser (pages stay cacheable) and
 * reloaded whenever the signed-in user changes, since signing in merges the guest cart.
 * Anything that changes the cart calls setCount with the count from its response.
 */
export function CartProvider({ children }: { children: React.ReactNode }) {
  const { data, isPending } = useSession();
  const userId = data?.user.id ?? null;
  const [count, setCount] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    const res = await apiSend<CartCount>("GET", "/api/cart/count");
    if (res.data) setCount(res.data.count);
  }, []);

  useEffect(() => {
    if (isPending) return;
    let live = true; // a slower answer for the previous user must not win
    void apiSend<CartCount>("GET", "/api/cart/count").then((res) => {
      if (live && res.data) setCount(res.data.count);
    });
    return () => {
      live = false;
    };
  }, [userId, isPending]);

  const value = useMemo(() => ({ count, setCount, refresh }), [count, refresh]);
  return <CartContext value={value}>{children}</CartContext>;
}

export function useCart(): CartState {
  const ctx = use(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}
