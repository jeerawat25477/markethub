"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";

/**
 * While a just-paid order still shows "awaiting payment" (the webhook is on its way),
 * re-renders the page every 1.5 s for up to a minute.
 */
export function OrderRefresher({ active }: { active: boolean }) {
  const router = useRouter();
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
  return null;
}
