/**
 * Builds products.search_text: one lower-cased string matched with ILIKE '%q%'
 * on a trigram index. Thai has no spaces between words, so substring matching
 * is what makes "ยืด" find "เสื้อยืด" (ADR-012).
 */
export function buildSearchText(parts: {
  title: string;
  brand?: string | null;
  skus?: string[];
  categoryNames?: string[];
}): string {
  return [parts.title, parts.brand ?? "", ...(parts.skus ?? []), ...(parts.categoryNames ?? [])]
    .map(normalizeSearch)
    .filter(Boolean)
    .join(" | ");
}

/** Lower-case, NFC-normalise and collapse whitespace. Applied to both stored text and queries. */
export function normalizeSearch(input: string): string {
  return input.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Escapes LIKE wildcards so user input is matched literally. */
export function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (c) => `\\${c}`);
}
