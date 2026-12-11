import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/auth/sign-in-form";
import { AuthCard } from "@/components/auth/form-parts";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/navigation";
import { safeNext } from "@/lib/safe-next";
import { getMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/sign-in">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Auth" });
  return { title: t("signInTitle"), robots: { index: false } };
}

export default async function SignInPage({ params, searchParams }: PageProps<"/[locale]/sign-in">) {
  const { locale } = await params;
  const { next } = await searchParams;
  // Already signed in: go where they were heading
  if (await getMe()) redirect(safeNext(typeof next === "string" ? next : null) ?? getPathname({ href: "/account", locale }));
  const t = await getTranslations("Auth");
  return (
    <AuthCard
      title={t("signInTitle")}
      footer={
        <div className="flex flex-col gap-3">
          <Link href="/forgot-password" className="text-link underline underline-offset-4 hover:decoration-2">
            {t("forgot")}
          </Link>
          <p className="text-muted-foreground">{t("noAccount")}</p>
          <Link href="/sign-up" className="rounded-full border bg-surface px-4 py-2 font-medium hover:bg-muted">
            {t("createAccount")}
          </Link>
        </div>
      }
    >
      <Suspense>
        <SignInForm />
      </Suspense>
    </AuthCard>
  );
}
