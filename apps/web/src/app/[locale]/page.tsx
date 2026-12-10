import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SystemStatus, SystemStatusSkeleton } from "@/components/system/system-status";

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Home");

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-10">
      <section className="rounded-lg bg-surface p-6 shadow-card sm:p-8">
        <p className="text-sm font-medium text-muted-foreground">{t("eyebrow")}</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{t("title")}</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">{t("body")}</p>
      </section>
      <Suspense fallback={<SystemStatusSkeleton />}>
        <SystemStatus />
      </Suspense>
    </div>
  );
}
