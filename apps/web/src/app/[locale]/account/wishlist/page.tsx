import type { Metadata } from "next";
import type { WishlistDto } from "@repo/contracts";
import { getTranslations } from "next-intl/server";
import { WishlistView } from "@/components/account/wishlist-view";
import { apiGet } from "@/lib/api";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/account/wishlist">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Wishlist" });
  return { title: t("title"), robots: { index: false } };
}

export default async function WishlistPage() {
  await requireMe("/account/wishlist");
  const wishlist = await apiGet<WishlistDto>("/api/wishlist", { auth: true });
  return <WishlistView initial={wishlist?.items ?? []} />;
}
