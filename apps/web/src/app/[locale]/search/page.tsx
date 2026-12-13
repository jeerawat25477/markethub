import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { connection } from "next/server";
import type { SearchResponse } from "@repo/contracts";
import { DocumentTitle } from "@/components/catalog/document-title";
import { Listing } from "@/components/catalog/listing";
import { apiGet } from "@/lib/api";
import { readListingParams, toApiQuery } from "@/lib/catalog";

export async function generateMetadata({ params, searchParams }: PageProps<"/[locale]/search">): Promise<Metadata> {
  const { locale } = await params;
  const { q } = readListingParams(await searchParams);
  const t = await getTranslations({ locale, namespace: "Listing" });
  // Result pages are thin duplicates of the catalog: keep them out of the index
  return { title: q ? t("searchTitle", { q }) : t("allProducts"), robots: { index: false, follow: true } };
}

export default async function SearchPage({ params, searchParams }: PageProps<"/[locale]/search">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await connection();
  const p = readListingParams(await searchParams);
  const [t, result] = await Promise.all([
    getTranslations("Listing"),
    apiGet<SearchResponse>(`/api/catalog/search?${toApiQuery(p)}`),
  ]);
  const title = p.q ? t("searchTitle", { q: p.q }) : t("allProducts");
  return (
    <>
      <DocumentTitle title={title} />
      <Listing base="/search" params={p} result={result} title={title} showCategories />
    </>
  );
}
