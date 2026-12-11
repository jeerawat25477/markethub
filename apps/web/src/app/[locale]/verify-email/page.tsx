import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/auth/form-parts";
import { VerifyEmailPanel } from "@/components/auth/verify-email-panel";
import { Link } from "@/i18n/navigation";

export async function generateMetadata({ params }: PageProps<"/[locale]/verify-email">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Auth" });
  return { title: t("verifyTitle"), robots: { index: false } };
}

export default async function VerifyEmailPage() {
  const t = await getTranslations("Auth");
  return (
    <AuthCard
      title={t("verifyTitle")}
      footer={
        <Link href="/sign-in" className="text-link underline underline-offset-4 hover:decoration-2">
          {t("backToSignIn")}
        </Link>
      }
    >
      <VerifyEmailPanel />
    </AuthCard>
  );
}
