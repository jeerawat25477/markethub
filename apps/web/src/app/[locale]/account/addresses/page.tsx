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

/** `?next=/checkout/<id>` (from checkout) shows a link back once an address is added. */
const CHECKOUT_PATH = /^\/checkout\/[0-9a-f-]{36}$/;

export default async function AddressesPage({ searchParams }: PageProps<"/[locale]/account/addresses">) {
  await requireMe("/account/addresses");
  const { next } = await searchParams;
  const backHref = typeof next === "string" && CHECKOUT_PATH.test(next) ? next : undefined;
  const addresses = (await apiGet<AddressDto[]>("/api/account/addresses", { auth: true })) ?? [];
  return <AddressBook initial={addresses} backHref={backHref} />;
}
