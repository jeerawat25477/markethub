"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { ReviewList } from "@repo/contracts";
import { Stars } from "@/components/reviews/stars";
import { optionsLabel } from "@/lib/cart";
import { apiSend } from "@/lib/client-api";
import { formatDateTime } from "@/lib/orders";
import { cn } from "@/lib/utils";

/** Summary with a star histogram (also a filter) and pages of reviews by real buyers. */
export function ProductReviews({ slug, initial }: { slug: string; initial: ReviewList }) {
  const t = useTranslations("Reviews");
  const locale = useLocale();
  const [list, setList] = useState(initial);
  const [rating, setRating] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const { summary } = initial;

  async function load(page: number, r: number | null) {
    setBusy(true);
    const res = await apiSend<ReviewList>("GET", `/api/catalog/products/${encodeURIComponent(slug)}/reviews?page=${page}${r ? `&rating=${r}` : ""}`);
    setBusy(false);
    if (res.data) {
      setList(res.data);
      setRating(r);
    }
  }

  if (summary.count === 0) return <p className="text-sm text-muted-foreground">{t("none")}</p>;

  return (
    <div className="grid gap-6 md:grid-cols-[16rem_1fr]">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Stars value={summary.average} label={t("outOf", { avg: summary.average.toFixed(1) })} className="[&_svg]:size-5" />
          <span className="font-semibold" data-testid="reviews-average">
            {t("outOf", { avg: summary.average.toFixed(1) })}
          </span>
        </div>
        <p className="text-sm text-muted-foreground" data-testid="reviews-count">
          {t("count", { count: summary.count })}
        </p>
        <ul className="space-y-1" aria-label={t("filter")}>
          {summary.histogram.map((n, i) => {
            const star = 5 - i;
            const pct = summary.count ? Math.round((n / summary.count) * 100) : 0;
            return (
              <li key={star}>
                <button
                  type="button"
                  disabled={busy || n === 0}
                  aria-pressed={rating === star}
                  onClick={() => load(1, rating === star ? null : star)}
                  className={cn("flex w-full items-center gap-2 rounded px-1 text-sm hover:bg-muted disabled:opacity-50", rating === star && "bg-muted font-semibold")}
                >
                  <span className="w-12 shrink-0 text-left">{t("starRow", { star })}</span>
                  <span className="h-3 flex-1 overflow-hidden rounded bg-muted" aria-hidden>
                    <span className="block h-full bg-rating" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="w-10 shrink-0 text-right text-muted-foreground">{pct}%</span>
                </button>
              </li>
            );
          })}
        </ul>
        {rating && (
          <button type="button" className="text-sm underline underline-offset-4" onClick={() => load(1, null)}>
            {t("all")}
          </button>
        )}
      </div>
      <div className="space-y-4" aria-busy={busy || undefined}>
        <ul className="divide-y">
          {list.items.map((r) => (
            <li key={r.id} className="space-y-1 py-3 text-sm first:pt-0" data-testid="review">
              <div className="flex flex-wrap items-center gap-2">
                <Stars value={r.rating} label={t("outOf", { avg: r.rating })} />
                <span className="font-medium">{r.author}</span>
                <span className="rounded-full bg-success/10 px-2 py-0.5 text-xs text-success">{t("verified")}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                {formatDateTime(r.createdAt, locale, false)}
                {r.edited ? ` · ${t("edited")}` : ""}
                {r.options.length > 0 ? ` · ${optionsLabel(r.options, locale)}` : ""}
              </p>
              {r.body && <p className="whitespace-pre-line">{r.body}</p>}
              {r.sellerReply && (
                <div className="rounded-md bg-page p-2">
                  <p className="text-xs font-medium">{t("storeReply")}</p>
                  <p className="whitespace-pre-line">{r.sellerReply}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
        {list.pageCount > 1 && (
          <nav className="flex items-center justify-between gap-2 text-sm" aria-label={t("pageOf", { page: list.page, count: list.pageCount })}>
            <button type="button" className="underline disabled:no-underline disabled:opacity-50" disabled={busy || list.page <= 1} onClick={() => load(list.page - 1, rating)}>
              {t("prev")}
            </button>
            <span>{t("pageOf", { page: list.page, count: list.pageCount })}</span>
            <button type="button" className="underline disabled:no-underline disabled:opacity-50" disabled={busy || list.page >= list.pageCount} onClick={() => load(list.page + 1, rating)}>
              {t("next")}
            </button>
          </nav>
        )}
      </div>
    </div>
  );
}
