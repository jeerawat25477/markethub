import type { Metadata } from "next";
import type { AddressDto } from "@repo/contracts";
import { getTranslations } from "next-intl/server";
import { AddressBook } from "@/components/account/address-book";
import { apiGet } from "@/lib/api";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/account/addresses">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Account" });
  return { title: t("addressesTitle"), robots: { index: false } };
}

export default async function AddressesPage() {
  await requireMe("/account/addresses");
  const addresses = (await apiGet<AddressDto[]>("/api/account/addresses", { auth: true })) ?? [];
  return <AddressBook initial={addresses} />;
}
