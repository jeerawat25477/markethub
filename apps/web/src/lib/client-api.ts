/** Browser calls to our API (same origin, session cookie included). */
export type ApiResult<T> = { data: T; error: null } | { data: null; error: { code: string | null; status: number } };

export async function apiSend<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) return { data: null, error: { code: typeof json?.error === "string" ? json.error : null, status: res.status } };
    return { data: json as T, error: null };
  } catch {
    return { data: null, error: { code: null, status: 0 } };
  }
}
