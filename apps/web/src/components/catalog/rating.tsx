import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** Stars only when real reviews exist; otherwise say so plainly. */
export function Rating({ average, count, className }: { average: number; count: number; className?: string }) {
  const t = useTranslations("Product");
  if (count === 0) return <p className={cn("text-xs text-muted-foreground", className)}>{t("noReviews")}</p>;
  const rounded = Math.round(average * 2) / 2;
  return (
    <p className={cn("flex items-center gap-1 text-xs", className)}>
      <span className="sr-only">{t("ratingLabel", { rating: average.toFixed(1) })}</span>
      <span aria-hidden className="flex text-rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} className={cn("size-3.5", n <= rounded ? "fill-current" : "fill-none")} />
        ))}
      </span>
      <span className="text-muted-foreground">({t("reviews", { count })})</span>
    </p>
  );
}
