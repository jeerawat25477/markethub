/** Query-string helpers for the admin pages (filters live in the URL). */
type Param = string | string[] | undefined;

export const str = (v: Param) => (typeof v === "string" ? v.trim().slice(0, 100) : "");
export const oneOf = <T extends string>(v: Param, list: readonly T[]): T | undefined => (list.includes(v as T) ? (v as T) : undefined);

/** "a=1&b=x" without empty values. */
export function qs(o: Record<string, string | number | undefined | null>) {
  return new URLSearchParams(
    Object.entries(o)
      .filter(([, v]) => v !== undefined && v !== null && v !== "")
      .map(([k, v]) => [k, String(v)]),
  ).toString();
}

/** The same filters as an object for <Link href={{ pathname, query }}>. */
export const query = (o: Record<string, string | number | undefined | null>) => Object.fromEntries(new URLSearchParams(qs(o)));
