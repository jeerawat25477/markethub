import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/auth/form-parts";
import { Link } from "@/i18n/navigation";

export async function generateMetadata({ params }: PageProps<"/[locale]/verify-email/done">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Auth" });
  return { title: t("verifiedTitle"), robots: { index: false } };
}

/**
 * Better Auth sends people here after the link in the email: signed in on success,
 * or with ?error=… when the link expired or was already used.
 */
export default async function VerifyDonePage({ searchParams }: PageProps<"/[locale]/verify-email/done">) {
  const { error } = await searchParams;
  const t = await getTranslations("Auth");
  const cta = "rounded-full px-4 py-2.5 text-center text-sm font-semibold";
  if (error) {
    return (
      <AuthCard title={t("verifyFailedTitle")}>
        <p className="mb-4 text-sm">{t("verifyFailedBody")}</p>
        <Link href="/sign-in" className={`${cta} block bg-cta text-cta-foreground hover:bg-cta-hover`}>
          {t("signInSubmit")}
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t("verifiedTitle")}>
      <p role="status" className="mb-4 text-sm">
        {t("verifiedBody")}
      </p>
      <div className="flex flex-col gap-2">
        <Link href="/account" className={`${cta} bg-cta text-cta-foreground hover:bg-cta-hover`}>
          {t("goToAccount")}
        </Link>
        <Link href="/" className={`${cta} border bg-background hover:bg-muted`}>
          {t("startShopping")}
        </Link>
      </div>
    </AuthCard>
  );
}
