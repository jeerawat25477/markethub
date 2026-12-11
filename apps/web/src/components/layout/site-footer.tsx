import { useTranslations } from "next-intl";
import { brand } from "@/config/brand";
import { Link } from "@/i18n/navigation";
import { HELP_TOPICS } from "@/lib/help";

export function SiteFooter() {
  const t = useTranslations("Footer");
  const th = useTranslations("Help");
  return (
    <footer className="bg-header-muted text-sm text-header-foreground/80 print:hidden">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 md:flex-row md:justify-between">
        <div className="flex flex-col gap-1">
          <p className="font-semibold text-header-foreground">{brand.company.legalName}</p>
          <p>{brand.company.address}</p>
          <p>
            {brand.company.email} · {brand.company.phone}
          </p>
          <p className="mt-2">
            <Link href="/sell" className="font-semibold text-header-foreground hover:underline focus-visible:outline-2 focus-visible:outline-cta" data-testid="footer-sell">
              {t("sell")}
            </Link>
          </p>
          <p className="mt-2">{t("rights", { year: new Date().getUTCFullYear(), company: brand.name })}</p>
        </div>
        <nav aria-label={t("helpLinks")}>
          <p className="mb-2 font-semibold text-header-foreground">
            <Link href="/help" className="hover:underline focus-visible:outline-2 focus-visible:outline-cta">
              {t("help")}
            </Link>
          </p>
          <ul className="flex flex-col gap-1">
            {HELP_TOPICS.map((topic) => (
              <li key={topic}>
                <Link href={`/help/${topic}`} className="hover:underline focus-visible:outline-2 focus-visible:outline-cta">
                  {th(`topics.${topic}.title`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
