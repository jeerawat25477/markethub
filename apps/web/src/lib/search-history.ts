const KEY = "mh:search-history";
const MAX = 8;

/** Recent searches, newest first. Browser-only; every call tolerates storage being unavailable. */
export function readSearchHistory(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export function addSearchHistory(query: string): string[] {
  const q = query.trim();
  const next = [q, ...readSearchHistory().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function clearSearchHistory() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
