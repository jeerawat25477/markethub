import { useTranslations } from "next-intl";
import type { ProductCard as ProductCardDto } from "@repo/contracts";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { DealCountdown } from "./deal-countdown";
import { Price } from "./price";
import { ProductImage } from "./product-image";
import { Rating } from "./rating";

export function ProductCard({ product, priority = false, className }: { product: ProductCardDto; priority?: boolean; className?: string }) {
  const t = useTranslations("Product");
  return (
    <article
      data-testid="product-card"
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-lg bg-surface shadow-card transition-shadow hover:shadow-raised",
        className,
      )}
    >
      <div className="relative aspect-square bg-page">
        {product.image && (
          <ProductImage
            src={product.image.url}
            alt={product.image.alt}
            fill
            sizes="(min-width: 1280px) 240px, (min-width: 768px) 25vw, 50vw"
            priority={priority}
            className={cn("object-cover", !product.inStock && "opacity-60")}
          />
        )}
        {!product.inStock && (
          <span className="absolute top-2 left-2 rounded-sm bg-foreground/80 px-1.5 py-0.5 text-xs text-background">
            {t("outOfStock")}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <h3 className="line-clamp-2 min-h-10 text-sm leading-5">
          {/* The stretched link makes the whole card clickable with one tab stop */}
          <Link
            href={`/p/${product.slug}`}
            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-has-[a:focus-visible]:underline"
          >
            {product.title}
          </Link>
        </h3>
        <Price price={product.price} compareAt={product.compareAt} />
        {product.dealEndsAt && <DealCountdown endsAt={product.dealEndsAt} className="text-xs font-medium text-deal" />}
        <Rating average={product.rating.average} count={product.rating.count} />
        <p className="mt-auto truncate pt-1 text-xs text-muted-foreground">{product.store.name}</p>
      </div>
      <span
        aria-hidden
        // Drawn inside the edge: the card clips anything outside it (overflow-hidden for the rounded image)
        className="pointer-events-none absolute inset-0 rounded-lg ring-cta ring-inset group-has-[a:focus-visible]:ring-[3px]"
      />
    </article>
  );
}

export function ProductGrid({ products, className }: { products: ProductCardDto[]; className?: string }) {
  return (
    <ul className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5", className)}>
      {products.map((p, i) => (
        <li key={p.id} className="flex">
          <ProductCard product={p} priority={i < 4} className="w-full" />
        </li>
      ))}
    </ul>
  );
}
