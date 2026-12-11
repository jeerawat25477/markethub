"use client";

import { TicketPercent, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import type { AppliedCouponDto, CouponIssueReason } from "@repo/contracts";
import { money } from "@/lib/catalog";
import { useHydrated } from "@/lib/use-hydrated";

/** What the box needs back from the cart or checkout after a try. */
export type CouponAttempt = { ok: true } | { ok: false; reason: CouponIssueReason | null };

/**
 * A store's coupon in the cart or at checkout: a code field while none is chosen,
 * otherwise the code with what it takes off, or why it gives nothing yet.
 */
export function CouponBox({
  storeName,
  coupon,
  disabled,
  onApply,
  onRemove,
}: {
  storeName: string;
  coupon: AppliedCouponDto | null;
  disabled?: boolean;
  onApply: (code: string) => Promise<CouponAttempt>;
  onRemove: () => Promise<void>;
}) {
  const t = useTranslations("Coupon");
  const locale = useLocale();
  const ready = useHydrated();
  const id = useId();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const issueText = (reason: CouponIssueReason, shortBy?: AppliedCouponDto["discount"] | null) =>
    reason === "min_spend" && shortBy ? t("issues.min_spend", { amount: money(shortBy, locale) }) : t(`issues.${reason}`);

  if (coupon) {
    return (
      <div className="flex items-start gap-2 rounded-md border border-dashed p-3 text-sm" data-testid="coupon-applied" data-code={coupon.code}>
        <TicketPercent className="mt-0.5 size-4 shrink-0 text-deal" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{t("applied", { code: coupon.code })}</p>
          {coupon.issue ? (
            <p className="text-deal" role="status" data-testid="coupon-issue">
              {issueText(coupon.issue.reason, coupon.issue.shortBy)}
            </p>
          ) : (
            <p className="text-deal" data-testid="coupon-discount" data-amount={coupon.discount.amount}>
              {t("saves", { amount: money(coupon.discount, locale) })}
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={!ready || disabled || busy}
          onClick={async () => {
            setBusy(true);
            await onRemove();
            setBusy(false);
          }}
          aria-label={t("remove", { code: coupon.code })}
          className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <form
      className="space-y-1"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!code.trim()) return;
        setBusy(true);
        const result = await onApply(code);
        setBusy(false);
        if (result.ok) {
          setCode("");
          setError(null);
        } else setError(result.reason ? issueText(result.reason) : t("failed"));
      }}
    >
      <label htmlFor={id} className="text-sm font-medium">
        {t("label", { store: storeName })}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          maxLength={40}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          placeholder={t("placeholder")}
          className="h-9 min-w-0 flex-1 rounded-md border bg-surface px-3 text-sm uppercase focus-visible:outline-2 focus-visible:outline-ring"
          data-testid="coupon-input"
        />
        <button
          type="submit"
          disabled={!ready || disabled || busy || !code.trim()}
          className="h-9 shrink-0 rounded-md border bg-surface px-3 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
          data-testid="coupon-apply"
        >
          {t("apply")}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-deal" data-testid="coupon-error">
          {error}
        </p>
      )}
    </form>
  );
}

/** Turns an API answer into a box result (422 coupon_rejected carries the reason). */
export function attemptOf(res: { data: unknown; error: { code: string | null; body: Record<string, unknown> | null } | null }): CouponAttempt {
  if (res.data) return { ok: true };
  const reason = res.error?.code === "coupon_rejected" ? ((res.error.body?.reason as CouponIssueReason | undefined) ?? null) : null;
  return { ok: false, reason };
}
