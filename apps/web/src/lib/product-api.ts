import "server-only";
import { cache } from "react";
import type { ProductDetail } from "@repo/contracts";
import { apiGet } from "./api";

/** One fetch per request, shared by generateMetadata and the page. */
export const getProduct = cache((slug: string) =>
  apiGet<ProductDetail>(`/api/catalog/products/${encodeURIComponent(slug)}`, { revalidate: 60, allow404: true }),
);
