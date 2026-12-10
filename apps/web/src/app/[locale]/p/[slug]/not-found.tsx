import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export default function ProductNotFound() {
  const t = useTranslations("Product");
  return (
    <div className="mx-auto my-10 flex w-full max-w-lg flex-col items-center gap-2 rounded-lg bg-surface p-8 text-center shadow-card">
      <h1 className="text-lg font-semibold">{t("notFoundTitle")}</h1>
      <p className="text-sm text-muted-foreground">{t("notFoundBody")}</p>
      <Link href="/" className="mt-2 rounded-md bg-cta px-4 py-2 text-sm font-semibold text-cta-foreground hover:bg-cta-hover">
        {t("backHome")}
      </Link>
    </div>
  );
}
