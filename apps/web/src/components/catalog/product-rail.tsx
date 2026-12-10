import type { ReactNode } from "react";
import type { ProductCard as ProductCardDto } from "@repo/contracts";
import { Link } from "@/i18n/navigation";
import { ProductCard } from "./product-card";

/** A titled home-page section. `note` explains how the list is chosen. */
export function ProductRail({
  id,
  title,
  note,
  products,
  href,
  hrefLabel,
  aside,
}: {
  id: string;
  title: string;
  note: string;
  products: ProductCardDto[];
  href?: string;
  hrefLabel?: string;
  aside?: ReactNode;
}) {
  if (!products.length) return null;
  return (
    <section aria-labelledby={`${id}-title`} className="rounded-lg bg-surface p-4 shadow-card">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id={`${id}-title`} className="text-lg font-bold">
            {title}
          </h2>
          <p className="text-xs text-muted-foreground">{note}</p>
        </div>
        <div className="flex items-center gap-3">
          {aside}
          {href && (
            <Link href={href} className="text-sm font-medium text-primary-foreground underline-offset-4 hover:underline">
              {hrefLabel}
            </Link>
          )}
        </div>
      </div>
      <ul className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
        {products.map((p) => (
          <li key={p.id} className="flex w-40 shrink-0 snap-start sm:w-48">
            <ProductCard product={p} className="w-full shadow-none ring-1 ring-border" />
          </li>
        ))}
      </ul>
    </section>
  );
}
