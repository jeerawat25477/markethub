import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { connection } from "next/server";
import type { ReactNode } from "react";
import type { HomeResponse } from "@repo/contracts";
import { brand } from "@/config/brand";
import { ProductRail } from "@/components/catalog/product-rail";
import { HeroCarousel } from "@/components/home/hero-carousel";
import { RecentlyViewed } from "@/components/home/recently-viewed";
import { Link } from "@/i18n/navigation";
import { apiGet } from "@/lib/api";
import { pickName } from "@/lib/catalog";
import { alternatesFor } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  return { alternates: alternatesFor((await params).locale, "/") };
}

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await connection();
  const [t, home] = await Promise.all([
    getTranslations("Home"),
    apiGet<HomeResponse>("/api/catalog/home", { revalidate: 60 }),
  ]);

  const sections: Record<HomeResponse["sections"][number], ReactNode> = {
    banners: home.banners.length ? <HeroCarousel key="banners" banners={home.banners} /> : null,
    categories: home.categories.length ? (
      <section key="categories" aria-labelledby="cat-title" className="rounded-lg bg-surface p-4 shadow-card">
        <h2 id="cat-title" className="mb-3 text-lg font-bold">
          {t("categories")}
        </h2>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {home.categories.map((c) => (
            <li key={c.id}>
              <Link
                href={`/c/${c.slug}`}
                className="flex h-full flex-col items-center justify-center gap-1 rounded-md bg-page p-3 text-center text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-cta"
              >
                {pickName(c.name, locale)}
                <span className="text-xs font-normal text-muted-foreground">
                  {c.children.slice(0, 2).map((x) => pickName(x.name, locale)).join(" · ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    ) : null,
    flash_deals: <ProductRail key="deals" id="deals" title={t("flashDeals")} note={t("flashDealsNote")} products={home.flashDeals} />,
    featured: <ProductRail key="featured" id="featured" title={t("featured")} note={t("featuredNote")} products={home.featured} />,
    best_sellers: (
      <ProductRail
        key="best"
        id="best"
        title={t("bestSellers")}
        note={t("bestSellersNote")}
        products={home.bestSellers}
        href="/search?sort=best_selling"
        hrefLabel={t("seeAll")}
      />
    ),
    new_arrivals: (
      <ProductRail
        key="new"
        id="new"
        title={t("newArrivals")}
        note={t("newArrivalsNote")}
        products={home.newArrivals}
        href="/search?sort=newest"
        hrefLabel={t("seeAll")}
      />
    ),
  };
  // Sections in the order an admin set (Phase 7B); recently viewed (this browser's own) follows the first product rail
  const order = home.sections;
  const firstRail = order.findIndex((k) => k !== "banners" && k !== "categories");

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-4">
      <h1 className="sr-only">{brand.name}</h1>
      {order.map((key, i) => [sections[key], i === firstRail ? <RecentlyViewed key="recent" /> : null])}
      {firstRail === -1 ? <RecentlyViewed /> : null}
    </div>
  );
}
