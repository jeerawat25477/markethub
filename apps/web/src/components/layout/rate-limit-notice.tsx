"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { RATE_LIMITED_EVENT } from "@/lib/client-api";

/**
 * One message for every 429 from the API (ADR-055): apiSend raises an event with the
 * wait, so no form has to know about rate limits.
 */
export function RateLimitNotice() {
  const t = useTranslations("Common");
  useEffect(() => {
    const onLimited = (e: Event) => {
      const seconds = (e as CustomEvent<{ seconds: number }>).detail.seconds;
      toast.error(t("rateLimited", { seconds }), { id: "rate-limited" });
    };
    window.addEventListener(RATE_LIMITED_EVENT, onLimited);
    return () => window.removeEventListener(RATE_LIMITED_EVENT, onLimited);
  }, [t]);
  return null;
}
