import type { MetadataRoute } from "next";
import type { SitemapResponse } from "@repo/contracts";

type Locale = "th" | "en";
const LOCALES: Locale[] = ["th", "en"];

/** Public origin of the site (APP_URL), used for absolute canonical and sitemap URLs. */
// `||`, not `??`: Docker passes an unset build arg as "" (CI without repository variables)
export const siteUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");

/** Thai lives at the root and English under /en (ADR-009). */
export function localePath(locale: string, path: string): string {
  if (locale !== "en") return path;
  return path === "/" ? "/en" : `/en${path}`;
}

/** canonical + hreflang for a public page, so /en pages point at themselves, not at the Thai URL. */
export function alternatesFor(locale: string, path: string) {
  return {
    canonical: localePath(locale, path),
    languages: { th: localePath("th", path), en: localePath("en", path), "x-default": localePath("th", path) },
  };
}

const PAGES_ALWAYS = ["/", "/help"];

/** sitemap.xml entries: every public page in Thai, with the English version as an alternate. */
export function buildSitemap(data: SitemapResponse, helpTopics: readonly string[], base = siteUrl()): MetadataRoute.Sitemap {
  const entry = (path: string, lastModified?: string, priority?: number): MetadataRoute.Sitemap[number] => ({
    url: `${base}${localePath("th", path)}`,
    ...(lastModified && { lastModified }),
    ...(priority !== undefined && { priority }),
    alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `${base}${localePath(l, path)}`])) },
  });
  return [
    ...PAGES_ALWAYS.map((p) => entry(p, undefined, p === "/" ? 1 : 0.3)),
    ...helpTopics.map((t) => entry(`/help/${t}`, undefined, 0.3)),
    ...data.categories.map((c) => entry(`/c/${c.slug}`, c.updatedAt, 0.7)),
    ...data.products.map((p) => entry(`/p/${p.slug}`, p.updatedAt, 0.8)),
  ];
}

/** Paths crawlers should skip: per-visitor pages and the API. */
export const PRIVATE_PATHS = ["/account", "/cart", "/checkout", "/pay", "/seller", "/admin", "/sell", "/api/", "/search"];
