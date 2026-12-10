const KEY = "mh:recently-viewed";
const MAX = 12;

/** Product ids the shopper opened, newest first. Stored in this browser only. */
export function readRecentlyViewed(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export function recordRecentlyViewed(productId: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify([productId, ...readRecentlyViewed().filter((id) => id !== productId)].slice(0, MAX)));
  } catch {}
}

export function clearRecentlyViewed() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
