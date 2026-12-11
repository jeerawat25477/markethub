import type { MetadataRoute } from "next";
import { connection } from "next/server";
import type { SitemapResponse } from "@repo/contracts";
import { apiGet } from "@/lib/api";
import { HELP_TOPICS } from "@/lib/help";
import { buildSitemap } from "@/lib/seo";

/** sitemap.xml from the live catalog; the data is cached for an hour, so builds never need the API. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const data = await apiGet<SitemapResponse>("/api/catalog/sitemap", { revalidate: 3600 });
  return buildSitemap(data, HELP_TOPICS);
}
