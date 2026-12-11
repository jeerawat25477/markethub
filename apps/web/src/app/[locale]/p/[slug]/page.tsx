import type { Metadata } from "next";
import { Fragment } from "react";
import { alternatesFor } from "@/lib/seo";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { connection } from "next/server";
import { Suspense } from "react";
import type { ProductCard as ProductCardDto, ProductDetail, ReviewList } from "@repo/contracts";
import { ProductRail } from "@/components/catalog/product-rail";
import { ProductView } from "@/components/product/product-view";
import { ProductReviews } from "@/components/reviews/product-reviews";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { apiGet } from "@/lib/api";
import { pickName } from "@/lib/catalog";
import { getProduct } from "@/lib/product-api";

export async function generateMetadata({ params }: PageProps<"/[locale]/p/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  await connection();
  const product = await getProduct(slug);
  if (!product) return {};
  const description = product.description.split("\n")[0]?.slice(0, 160);
  return {
    title: product.title,
    description,
    alternates: alternatesFor(locale, `/p/${product.slug}`),
    openGraph: { title: product.title, description, images: product.images.slice(0, 1).map((i) => i.url) },
  };
}

/** schema.org Product. aggregateRating only when real reviews exist (never invent ratings). */
function jsonLd(p: ProductDetail) {
  const prices = p.variants.map((v) => v.price.amount);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.title,
    description: p.description,
    image: p.images.map((i) => i.url),
    sku: p.variants[0]?.sku,
    ...(p.brand && { brand: { "@type": "Brand", name: p.brand.name } }),
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "THB",
      lowPrice: (Math.min(...prices) / 100).toFixed(2),
      highPrice: (Math.max(...prices) / 100).toFixed(2),
      offerCount: p.variants.length,
      availability: p.variants.some((v) => v.available > 0) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      seller: { "@type": "Organization", name: p.store.name },
    },
    ...(p.rating.count > 0 && {
      aggregateRating: { "@type": "AggregateRating", ratingValue: p.rating.average, reviewCount: p.rating.count },
    }),
  };
}

async function Related({ slug }: { slug: string }) {
  const t = await getTranslations("Product");
  const items = await apiGet<ProductCardDto[]>(`/api/catalog/products/${encodeURIComponent(slug)}/related`, { revalidate: 300 }).catch(() => []);
  return <ProductRail id="related" title={t("related")} note="" products={items} />;
}

async function Reviews({ slug }: { slug: string }) {
  const list = await apiGet<ReviewList>(`/api/catalog/products/${encodeURIComponent(slug)}/reviews`).catch(() => null);
  if (!list) return null;
  return <ProductReviews slug={slug} initial={list} />;
}

export default async function ProductPage({ params, searchParams }: PageProps<"/[locale]/p/[slug]">) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  await connection();
  const [product, sp, t, tb] = await Promise.all([
    getProduct(slug),
    searchParams,
    getTranslations("Product"),
    getTranslations("Breadcrumb"),
  ]);
  if (!product) notFound();
  const sku = typeof sp.variant === "string" ? sp.variant : undefined;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-4">
      <script
        type="application/ld+json"
        // JSON.stringify output with "<" escaped cannot break out of the script tag
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(product)).replace(/</g, "\\u003c") }}
      />
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/" />}>{tb("home")}</BreadcrumbLink>
          </BreadcrumbItem>
          {product.breadcrumb.map((c) => (
            <Fragment key={c.id}>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbLink render={<Link href={`/c/${c.slug}`} />}>{pickName(c.name, locale)}</BreadcrumbLink>
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>

      <div className="rounded-lg bg-surface p-4 shadow-card">
        <ProductView key={product.id} product={product} initialSku={sku} />
      </div>

      {product.specs.length > 0 && (
        <section aria-labelledby="specs-title" className="rounded-lg bg-surface p-4 shadow-card">
          <h2 id="specs-title" className="mb-2 text-lg font-bold">
            {t("specs")}
          </h2>
          <table className="w-full max-w-2xl text-sm">
            <tbody>
              {product.specs.map((s) => (
                <tr key={s.name.en} className="border-b last:border-b-0">
                  <th scope="row" className="w-1/3 bg-page px-3 py-2 text-left font-medium">
                    {pickName(s.name, locale)}
                  </th>
                  <td className="px-3 py-2">{s.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section aria-labelledby="reviews-title" className="rounded-lg bg-surface p-4 shadow-card">
        <h2 id="reviews-title" className="mb-1 text-lg font-bold">
          {t("reviewsTitle")}
        </h2>
        <Suspense fallback={<Skeleton className="h-40 w-full" />}>
          <Reviews slug={product.slug} />
        </Suspense>
      </section>

      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <Related slug={product.slug} />
      </Suspense>
    </div>
  );
}
