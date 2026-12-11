import { Suspense } from "react";
import { useTranslations } from "next-intl";
import { brand } from "@/config/brand";
import { Link } from "@/i18n/navigation";
import { getCategories } from "@/lib/catalog-api";
import { AccountMenu } from "./account-menu";
import { CartLink } from "./cart-link";
import { OrdersLink } from "./orders-link";
import { CategoryBar, CategoryDrawer } from "./category-menu";
import { LocaleSwitcher } from "./locale-switcher";
import { SearchBox } from "./search-box";

async function Categories({ variant }: { variant: "bar" | "drawer" }) {
  const categories = await getCategories();
  return variant === "bar" ? <CategoryBar categories={categories} /> : <CategoryDrawer categories={categories} />;
}

export function SiteHeader() {
  const t = useTranslations("Header");
  return (
    <header className="bg-header text-header-foreground print:hidden">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 md:flex-nowrap">
        <Suspense fallback={<span className="size-10 md:hidden" />}>
          <Categories variant="drawer" />
        </Suspense>
        <Link
          href="/"
          aria-label={t("home")}
          className="rounded-sm text-xl font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cta"
        >
          {brand.logo.primary}
          <span className="text-cta">{brand.logo.accent}</span>
        </Link>
        <div className="order-last w-full md:order-none md:w-auto md:flex-1">
          <Suspense fallback={<div className="h-10 rounded-md bg-surface" />}>
            <SearchBox />
          </Suspense>
        </div>
        <div className="ml-auto flex items-center gap-3 md:ml-0">
          <Suspense fallback={<span className="block w-16" />}>
            <LocaleSwitcher label={t("language")} />
          </Suspense>
          <AccountMenu />
          <OrdersLink />
          <CartLink />
        </div>
      </div>
      <div className="bg-header-muted">
        <div className="mx-auto w-full max-w-7xl px-2">
          <Suspense fallback={<div className="hidden h-9 md:block" />}>
            <Categories variant="bar" />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
