import "server-only";
import { cache } from "react";
import type { ProductDetail } from "@repo/contracts";
import { apiGet } from "./api";

/**
 * One fetch per request, shared by generateMetadata and the page. Not in the data cache:
 * Next stores only 200 responses, so once a product is taken down, archived or its store
 * suspended, the API's 404 would never replace a cached copy and the page would stay up.
 */
export const getProduct = cache((slug: string) =>
  apiGet<ProductDetail>(`/api/catalog/products/${encodeURIComponent(slug)}`, { allow404: true }),
);
