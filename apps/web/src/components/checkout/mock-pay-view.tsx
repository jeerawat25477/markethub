"use client";

import { ShieldAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import type { MockCompleteBody, MockPaymentDto } from "@repo/contracts";
import { Link, useRouter } from "@/i18n/navigation";
import { money } from "@/lib/catalog";
import { apiSend } from "@/lib/client-api";
import { formatTime } from "@/lib/orders";
import { useHydrated } from "@/lib/use-hydrated";

/** The simulated provider page: pick the result, which reaches the shop as a signed webhook. */
export function MockPayView({ payment }: { payment: MockPaymentDto }) {
  const t = useTranslations("MockPay");
  const locale = useLocale();
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const ready = useHydrated(); // a click before hydration would be lost (full page load from checkout)

  async function complete(outcome: MockCompleteBody["outcome"]) {
    setSending(true);
    const res = await apiSend<{ orderId: string }>("POST", `/api/payments/mock/${payment.ref}/complete`, { outcome });
    if (res.data) {
      router.push(`/account/orders/${res.data.orderId}?placed=1`);
      return;
    }
    setSending(false);
    toast.error(res.error.code === "not_payable" ? t("notPayable") : t("failed"));
    router.refresh();
  }

  return (
    <div className="rounded-lg border bg-surface p-6 shadow-card">
      <p className="mb-4 flex items-center gap-2 rounded-md bg-cta/20 px-3 py-2 text-sm font-semibold" data-testid="mock-badge">
        <ShieldAlert className="size-4" aria-hidden /> {t("badge")}
      </p>
      <h1 className="text-xl font-semibold">{t("title", { number: payment.orderNumber })}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t("notice")}</p>
      <dl className="mt-4 flex items-baseline justify-between border-y py-3">
        <dt className="text-sm">{t("amount")}</dt>
        <dd className="text-2xl font-semibold text-price" data-testid="mock-amount" data-amount={payment.amount.amount}>
          {money(payment.amount, locale)}
        </dd>
      </dl>
      {payment.payable ? (
        <>
          <p className="mt-3 text-sm text-muted-foreground">{t("timeLeft", { time: formatTime(payment.expiresAt, locale) })}</p>
          <div className="mt-4 grid gap-2">
            <button
              type="button"
              onClick={() => complete("succeeded")}
              disabled={sending || !ready}
              data-testid="mock-succeed"
              className="h-11 rounded-full bg-cta px-4 text-sm font-semibold text-cta-foreground hover:bg-cta-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60"
            >
              {sending ? t("sending") : t("succeed")}
            </button>
            <button
              type="button"
              onClick={() => complete("failed")}
              disabled={sending || !ready}
              data-testid="mock-fail"
              className="h-11 rounded-full border bg-surface px-4 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
            >
              {t("fail")}
            </button>
          </div>
        </>
      ) : (
        <div className="mt-4 space-y-2 text-sm">
          <p data-testid="mock-not-payable">{t("notPayable")}</p>
          <Link href={`/account/orders/${payment.orderId}`} className="font-medium underline underline-offset-4 hover:no-underline">
            {t("viewOrder")}
          </Link>
        </div>
      )}
    </div>
  );
}
