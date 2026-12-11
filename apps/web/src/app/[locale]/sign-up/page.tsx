import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/auth/form-parts";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { Link, redirect } from "@/i18n/navigation";
import { getMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/sign-up">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Auth" });
  return { title: t("signUpTitle"), robots: { index: false } };
}

export default async function SignUpPage({ params }: PageProps<"/[locale]/sign-up">) {
  const { locale } = await params;
  if (await getMe()) redirect({ href: "/account", locale });
  const t = await getTranslations("Auth");
  return (
    <AuthCard
      title={t("signUpTitle")}
      footer={
        <p>
          {t("haveAccount")}{" "}
          <Link href="/sign-in" className="text-link underline underline-offset-4 hover:decoration-2">
            {t("signInSubmit")}
          </Link>
        </p>
      }
    >
      <SignUpForm />
    </AuthCard>
  );
}
