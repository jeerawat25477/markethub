import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { brand } from "@/config/brand";
import { LocaleSwitcher } from "./locale-switcher";

export function SiteHeader() {
  const t = useTranslations("Header");
  return (
    <header className="bg-header text-header-foreground">
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-4 px-4">
        <Link
          href="/"
          aria-label={t("home")}
          className="rounded-sm text-xl font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cta"
        >
          {brand.logo.primary}
          <span className="text-cta">{brand.logo.accent}</span>
        </Link>
        <LocaleSwitcher label={t("language")} />
      </div>
    </header>
  );
}
