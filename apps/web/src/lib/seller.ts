import "server-only";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { API_INTERNAL_URL, ApiError } from "./api";

/**
 * GET for Seller Center and admin pages, with the visitor's cookies. A 403 (not a seller,
 * no store, not an admin) returns null so the page can show <NoAccess/>; a 404 is notFound().
 * Call requireMe() first, so a signed-out visitor goes to sign-in instead.
 */
export async function sellerGet<T>(path: string): Promise<T | null> {
  const res = await fetch(`${API_INTERNAL_URL}${path}`, {
    cache: "no-store",
    headers: { cookie: (await cookies()).toString() },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 403 || res.status === 401) return null;
  if (res.status === 404) notFound();
  if (!res.ok) throw new ApiError(res.status, path);
  return (await res.json()) as T;
}

/** Page number from the query string (1…1000). */
export const pageParam = (value: string | string[] | undefined) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : 1;
};
