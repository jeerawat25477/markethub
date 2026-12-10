import "server-only";
import { connection } from "next/server";
import type { CategoryNode } from "@repo/contracts";
import { apiGet } from "./api";

/** Categories change rarely; the header tolerates the API being down by hiding the menu. */
export async function getCategories(): Promise<CategoryNode[]> {
  await connection();
  try {
    return await apiGet<CategoryNode[]>("/api/catalog/categories", { revalidate: 300 });
  } catch {
    return [];
  }
}
