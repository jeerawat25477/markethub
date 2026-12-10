import type { Metadata } from "next";
import { MapPin, Package, UserRound, Heart } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/account">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Account" });
  return { title: t("title"), robots: { index: false } };
}

export default async function AccountPage() {
  const me = await requireMe("/account");
  const t = await getTranslations("Account");
  const format = await getFormatter();
  const cards = [
    { href: "/account/profile", icon: UserRound, title: t("profileCard"), body: t("profileCardBody") },
    { href: "/account/addresses", icon: MapPin, title: t("addressesCard"), body: t("addressesCardBody") },
    { href: "/account/wishlist", icon: Heart, title: t("wishlistCard"), body: t("wishlistCardBody") },
  ] as const;
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">{t("hello", { name: me.user.name })}</h1>
        <p className="text-sm text-muted-foreground">
          {t("memberSince", { date: format.dateTime(new Date(me.user.createdAt), { dateStyle: "long" }) })} · {t(`role.${me.user.role}`)}
        </p>
      </header>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(({ href, icon: Icon, title, body }) => (
          <li key={href}>
            <Link href={href} className="flex h-full gap-3 rounded-lg border bg-surface p-4 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
              <Icon className="mt-0.5 size-6 shrink-0 text-muted-foreground" aria-hidden />
              <span>
                <span className="block font-semibold">{title}</span>
                <span className="text-sm text-muted-foreground">{body}</span>
              </span>
            </Link>
          </li>
        ))}
        {/* Orders arrive in Phase 4: shown as information, not as a link that leads nowhere */}
        <li className="flex gap-3 rounded-lg border border-dashed p-4 text-muted-foreground">
          <Package className="mt-0.5 size-6 shrink-0" aria-hidden />
          <span>
            <span className="block font-semibold">{t("ordersCard")}</span>
            <span className="text-sm">{t("ordersCardBody")}</span>
          </span>
        </li>
      </ul>
    </div>
  );
}
