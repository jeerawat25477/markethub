import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PasswordCard, ProfileForm, SessionsCard } from "@/components/account/profile-forms";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/account/profile">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Account" });
  return { title: t("profileTitle"), robots: { index: false } };
}

export default async function ProfilePage() {
  const me = await requireMe("/account/profile");
  const t = await getTranslations("Account");
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{t("profileTitle")}</h1>
      <ProfileForm me={me} />
      <PasswordCard />
      <SessionsCard />
    </div>
  );
}
