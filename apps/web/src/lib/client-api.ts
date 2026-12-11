/** Window event raised on a 429; RateLimitNotice turns it into a toast. */
export const RATE_LIMITED_EVENT = "markethub:rate-limited";

/** Browser calls to our API (same origin, session cookie included). */
export type ApiResult<T> =
  | { data: T; error: null }
  | { data: null; error: { code: string | null; status: number; body: Record<string, unknown> | null } };

export async function apiSend<T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method,
      headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (res.status === 429) {
      const seconds = Math.max(1, Number(res.headers.get("retry-after")) || 60);
      window.dispatchEvent(new CustomEvent(RATE_LIMITED_EVENT, { detail: { seconds } }));
    }
    if (!res.ok) return { data: null, error: { code: typeof json?.error === "string" ? json.error : null, status: res.status, body: json } };
    return { data: json as T, error: null };
  } catch {
    return { data: null, error: { code: null, status: 0, body: null } };
  }
}

/**
 * Only follow http(s) URLs the API returned (Next warns that router.push/location with an
 * unchecked URL can run `javascript:`). Same-origin URLs become paths.
 */
export function safeRedirectUrl(url: string): string | null {
  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.origin === window.location.origin ? parsed.pathname + parsed.search : parsed.toString();
  } catch {
    return null;
  }
}
