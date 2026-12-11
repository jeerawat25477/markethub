import "server-only";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

/** Title for an admin page (never indexed). `key` is under the "Admin" namespace. */
export async function adminMetadata(params: Promise<{ locale: string }>, key: string): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Admin" });
  return { title: t(key as never), robots: { index: false } };
}
