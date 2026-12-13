"use client";

import { useEffect } from "react";

/**
 * Keeps the tab title in step with the page after a client navigation that changes only the query
 * string (e.g. a second search from /search). Next 16's client router can reuse the cached <head>
 * for the same page even though the server sent the new title (docs/memory-bank/techContext.md).
 * Pass the same string as generateMetadata's title.
 */
export function DocumentTitle({ title }: { title: string }) {
  useEffect(() => {
    document.title = title;
  }, [title]);
  return null;
}
