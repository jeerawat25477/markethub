import type { Metadata } from "next";
import { alternatesFor } from "@/lib/seo";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { connection } from "next/server";
import type { SearchResponse } from "@repo/contracts";
import { Listing } from "@/components/catalog/listing";
import { apiGet } from "@/lib/api";
import { pickName, readListingParams, toApiQuery } from "@/lib/catalog";

async function load(slug: string, sp: Record<string, string | string[] | undefined>) {
  const p = { ...readListingParams(sp), category: undefined };
  const result = await apiGet<SearchResponse>(`/api/catalog/search?${toApiQuery({ ...p, category: slug })}`, { revalidate: 60 });
  return { p, result };
}

export async function generateMetadata({ params, searchParams }: PageProps<"/[locale]/c/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  await connection();
  const { result } = await load(slug, await searchParams);
  if (!result.category) return {};
  return { title: pickName(result.category.name, locale), alternates: alternatesFor(locale, `/c/${slug}`) };
}

export default async function CategoryPage({ params, searchParams }: PageProps<"/[locale]/c/[slug]">) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  await connection();
  const { p, result } = await load(slug, await searchParams);
  if (!result.category) notFound();
  return <Listing base={`/c/${slug}`} params={p} result={result} title={pickName(result.category.name, locale)} showCategories={false} />;
}
