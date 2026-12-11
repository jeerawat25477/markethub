import type { MetadataRoute } from "next";
import { localePath, PRIVATE_PATHS, siteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS.flatMap((p) => (p.startsWith("/api") ? [p] : [localePath("th", p), localePath("en", p)])) },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
