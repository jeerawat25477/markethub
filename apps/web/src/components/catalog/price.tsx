import { useLocale, useTranslations } from "next-intl";
import type { ProductCard } from "@repo/contracts";
import { discountPercent, money } from "@/lib/catalog";
import { cn } from "@/lib/utils";

type Props = Pick<ProductCard, "price" | "compareAt"> & { size?: "sm" | "lg"; className?: string };

export function Price({ price, compareAt, size = "sm", className }: Props) {
  const locale = useLocale();
  const t = useTranslations("Product");
  const percent = compareAt ? discountPercent(price.amount, compareAt.amount) : 0;
  return (
    <div className={cn("flex flex-wrap items-baseline gap-x-2 gap-y-0.5", className)}>
      <span
        data-testid="price"
        data-amount={price.amount}
        className={cn("font-semibold text-price", size === "lg" ? "text-3xl" : "text-lg", percent > 0 && "text-deal")}
      >
        {money(price, locale)}
      </span>
      {compareAt && percent > 0 && (
        <>
          <span className={cn("text-muted-foreground line-through", size === "lg" ? "text-base" : "text-xs")}>
            <span className="sr-only">{t("wasPrice")} </span>
            {money(compareAt, locale)}
          </span>
          <span className="rounded-sm bg-deal px-1 text-xs font-semibold text-white">{t("off", { percent })}</span>
        </>
      )}
    </div>
  );
}
