import type { Metadata } from "next";
import { alternatesFor } from "@/lib/seo";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { HELP_TOPICS } from "@/lib/help";

export async function generateMetadata({ params }: PageProps<"/[locale]/help">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Help" });
  return { title: t("title"), description: t("intro"), alternates: alternatesFor(locale, "/help") };
}

export default async function HelpPage() {
  const t = await getTranslations("Help");
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="mt-2 text-muted-foreground">{t("intro")}</p>
      <ul className="mt-6 grid gap-3 sm:grid-cols-2">
        {HELP_TOPICS.map((topic) => (
          <li key={topic}>
            <Link href={`/help/${topic}`} className="block rounded-lg border bg-surface p-4 font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
              {t(`topics.${topic}.title`)}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
