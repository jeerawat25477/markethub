import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { SellerStoreDto } from "@repo/contracts";
import { NoAccess } from "@/components/seller/no-access";
import { StoreForm } from "@/components/seller/store-form";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/seller/store">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Seller" });
  return { title: t("storeTitle"), robots: { index: false } };
}

export default async function StorePage() {
  await requireMe("/seller/store");
  const store = await sellerGet<SellerStoreDto>("/api/seller/store");
  if (!store) return <NoAccess kind="seller" />;
  return <StoreForm initial={store} />;
}
