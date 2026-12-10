import "server-only";

/** Base URL for calling Elysia from server code. Browsers use same-origin /api instead. */
export const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    path: string,
  ) {
    super(`API ${status} for ${path}`);
  }
}

type Options = {
  /** Seconds to keep the response in Next's data cache; omit for no caching. */
  revalidate?: number;
  /** Return null on 404 instead of throwing (detail pages turn this into notFound()). */
  allow404?: boolean;
};

/**
 * Server-side GET to the Elysia API. Response types come from @repo/contracts,
 * the same TypeBox schemas the API validates its responses against (ADR-013).
 * Pages call `connection()` first, so builds never need the API running.
 */
export async function apiGet<T>(path: string, opts: Options & { allow404: true }): Promise<T | null>;
export async function apiGet<T>(path: string, opts?: Options): Promise<T>;
export async function apiGet<T>(path: string, opts: Options = {}): Promise<T | null> {
  const res = await fetch(`${API_INTERNAL_URL}${path}`, {
    ...(opts.revalidate ? { next: { revalidate: opts.revalidate } } : { cache: "no-store" as const }),
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 404 && opts.allow404) return null;
  if (!res.ok) throw new ApiError(res.status, path);
  return (await res.json()) as T;
}
