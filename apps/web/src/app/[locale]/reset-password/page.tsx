import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/auth/form-parts";
import { ResetPasswordForm } from "@/components/auth/password-forms";

export async function generateMetadata({ params }: PageProps<"/[locale]/reset-password">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Auth" });
  // The URL carries a one-time token: keep it out of search engines and referrers
  return { title: t("resetTitle"), robots: { index: false }, referrer: "no-referrer" };
}

/** Better Auth's emailed link lands here with ?token=… (or ?error=INVALID_TOKEN). */
export default async function ResetPasswordPage({ searchParams }: PageProps<"/[locale]/reset-password">) {
  const { token, error } = await searchParams;
  const t = await getTranslations("Auth");
  return (
    <AuthCard title={t("resetTitle")}>
      <ResetPasswordForm token={typeof token === "string" ? token : null} linkError={Boolean(error)} />
    </AuthCard>
  );
}
