import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

/** Shown instead of a Seller Center or admin page the visitor may not use. */
export async function NoAccess({ kind }: { kind: "seller" | "admin" }) {
  const t = await getTranslations("Seller");
  return (
    <div className="mx-auto max-w-md rounded-lg border bg-surface px-6 py-10 text-center" data-testid="no-access">
      <h1 className="text-xl font-semibold">{t(kind === "admin" ? "noAccessAdmin" : "noAccessTitle")}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t(kind === "admin" ? "noAccessAdminBody" : "noAccessBody")}</p>
      {kind === "seller" ? (
        <Link href="/sell" className="mt-4 inline-block rounded-full bg-cta px-5 py-2 text-sm font-semibold text-cta-foreground hover:bg-cta-hover">
          {t("goSell")}
        </Link>
      ) : null}
    </div>
  );
}
