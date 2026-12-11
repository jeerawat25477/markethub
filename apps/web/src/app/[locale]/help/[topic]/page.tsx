import type { Metadata } from "next";
import { alternatesFor } from "@/lib/seo";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { brand } from "@/config/brand";
import { Link } from "@/i18n/navigation";
import { HELP_TOPICS, isHelpTopic } from "@/lib/help";

export function generateStaticParams() {
  return HELP_TOPICS.map((topic) => ({ topic }));
}

export async function generateMetadata({ params }: PageProps<"/[locale]/help/[topic]">): Promise<Metadata> {
  const { locale, topic } = await params;
  if (!isHelpTopic(topic)) return {};
  const t = await getTranslations({ locale, namespace: "Help" });
  return { title: `${t(`topics.${topic}.title`)} · ${t("title")}`, alternates: alternatesFor(locale, `/help/${topic}`) };
}

export default async function HelpTopicPage({ params }: PageProps<"/[locale]/help/[topic]">) {
  const { topic } = await params;
  if (!isHelpTopic(topic)) notFound();
  const t = await getTranslations("Help");
  const vars = { email: brand.company.email, phone: brand.company.phone, address: brand.company.address };
  // Paragraphs are a list in the messages; fill the contact placeholders ourselves
  const body = (t.raw(`topics.${topic}.body`) as string[]).map((p) => p.replace(/\{(\w+)\}/g, (_, k: keyof typeof vars) => vars[k] ?? ""));
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8">
      <nav aria-label={t("title")} className="mb-4 text-sm">
        <Link href="/help" className="text-link underline underline-offset-4 hover:decoration-2">
          {t("title")}
        </Link>
      </nav>
      <article className="rounded-lg border bg-surface p-6">
        <h1 className="mb-4 text-2xl font-semibold">{t(`topics.${topic}.title`)}</h1>
        <div className="flex flex-col gap-3 leading-relaxed">
          {body.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      </article>
    </div>
  );
}
