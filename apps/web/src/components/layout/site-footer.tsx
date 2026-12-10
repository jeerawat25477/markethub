import { useTranslations } from "next-intl";
import { brand } from "@/config/brand";

export function SiteFooter() {
  const t = useTranslations("Footer");
  return (
    <footer className="bg-header-muted text-sm text-header-foreground/80">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-1 px-4 py-6">
        <p className="font-semibold text-header-foreground">{brand.company.legalName}</p>
        <p>{brand.company.address}</p>
        <p>
          {brand.company.email} · {brand.company.phone}
        </p>
        <p className="mt-2">{t("rights", { year: new Date().getUTCFullYear(), company: brand.name })}</p>
      </div>
    </footer>
  );
}
