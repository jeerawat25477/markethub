import { getTranslations } from "next-intl/server";

/** Minimal admin shell (Phase 7 grows it into the full dashboard). Pages check access themselves. */
export default async function AdminLayout({ children }: LayoutProps<"/[locale]/admin">) {
  const t = await getTranslations("Admin");
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      <p className="mb-4 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("area")}</p>
      {children}
    </div>
  );
}
