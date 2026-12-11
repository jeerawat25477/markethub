import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { ImportList } from "@repo/contracts";
import { ImportPanel } from "@/components/seller/import-panel";
import { NoAccess } from "@/components/seller/no-access";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/seller/imports">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Seller" });
  return { title: t("importsTitle"), robots: { index: false } };
}

export default async function ImportsPage() {
  await requireMe("/seller/imports");
  const list = await sellerGet<ImportList>("/api/seller/imports");
  if (!list) return <NoAccess kind="seller" />;
  return <ImportPanel initial={list} />;
}
