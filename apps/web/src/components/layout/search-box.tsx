"use client";

import { Clock, Search } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { SuggestResponse } from "@repo/contracts";
import { useRouter } from "@/i18n/navigation";
import { pickName } from "@/lib/catalog";
import { addSearchHistory, clearSearchHistory, readSearchHistory } from "@/lib/search-history";
import { cn } from "@/lib/utils";

type Option = { key: string; label: string; href: string; group: "recent" | "products" | "categories" | "brands" | "query"; image?: string };

const DEBOUNCE_MS = 200;

/**
 * Header search: an ARIA 1.2 combobox. Empty input lists recent searches (kept
 * in localStorage); typing lists suggestions from /api/catalog/suggest.
 */
export function SearchBox() {
  const t = useTranslations("Header");
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const [value, setValue] = useState(() => params.get("q") ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [history, setHistory] = useState<string[]>([]);
  const [suggest, setSuggest] = useState<SuggestResponse | null>(null);

  // Keep the box in step with the URL when navigating between searches
  const urlQ = params.get("q") ?? "";
  const [syncedQ, setSyncedQ] = useState(urlQ);
  if (urlQ !== syncedQ) {
    setSyncedQ(urlQ);
    setValue(urlQ);
  }

  const trimmed = value.trim();
  useEffect(() => {
    if (!trimmed) return; // the empty box shows history, not suggestions
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/catalog/suggest?q=${encodeURIComponent(trimmed)}`, { signal: controller.signal });
        if (res.ok) setSuggest((await res.json()) as SuggestResponse);
      } catch {
        // Aborted or offline: keep the previous suggestions
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed]);

  const options = useMemo<Option[]>(() => {
    if (!trimmed) {
      return history.map((q) => ({ key: `h-${q}`, label: q, href: `/search?q=${encodeURIComponent(q)}`, group: "recent" }));
    }
    const out: Option[] = [
      { key: "query", label: t("searchFor", { q: trimmed }), href: `/search?q=${encodeURIComponent(trimmed)}`, group: "query" },
    ];
    for (const p of suggest?.products ?? [])
      out.push({ key: `p-${p.slug}`, label: p.title, href: `/p/${p.slug}`, group: "products", image: p.image?.url });
    for (const c of suggest?.categories ?? [])
      out.push({ key: `c-${c.slug}`, label: pickName(c.name, locale), href: `/c/${c.slug}`, group: "categories" });
    for (const b of suggest?.brands ?? [])
      out.push({ key: `b-${b.slug}`, label: b.name, href: `/search?brand=${b.slug}`, group: "brands" });
    return out;
  }, [trimmed, history, suggest, locale, t]);

  const expanded = open && options.length > 0;

  function go(href: string, query?: string) {
    if (query) setHistory(addSearchHistory(query));
    setOpen(false);
    setActive(-1);
    inputRef.current?.blur();
    router.push(href);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const choice = expanded && active >= 0 ? options[active] : undefined;
    if (choice) return choose(choice);
    if (trimmed) go(`/search?q=${encodeURIComponent(trimmed)}`, trimmed);
  }

  function choose(o: Option) {
    go(o.href, o.group === "recent" ? o.label : o.group === "query" ? trimmed : undefined);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (options.length ? (i + 1) % options.length : -1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (options.length ? (i <= 0 ? options.length - 1 : i - 1) : -1));
    } else if (e.key === "Escape") {
      if (expanded) {
        e.preventDefault();
        setOpen(false);
        setActive(-1);
      }
    }
  }

  const groupLabel: Record<Option["group"], string | null> = {
    recent: t("recentSearches"),
    query: null,
    products: t("suggestProducts"),
    categories: t("suggestCategories"),
    brands: t("suggestBrands"),
  };

  return (
    <form role="search" onSubmit={onSubmit} className="relative flex-1">
      <label htmlFor={`${listId}-input`} className="sr-only">
        {t("search")}
      </label>
      <div className="flex h-10 overflow-hidden rounded-md bg-surface text-foreground focus-within:ring-3 focus-within:ring-cta">
        <input
          ref={inputRef}
          id={`${listId}-input`}
          name="q"
          type="search"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={100}
          placeholder={t("searchPlaceholder")}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => {
            setHistory(readSearchHistory());
            setOpen(true);
          }}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
        />
        <button
          type="submit"
          aria-label={t("searchSubmit")}
          className="flex w-12 items-center justify-center bg-cta text-cta-foreground hover:bg-cta-hover focus-visible:outline-none"
        >
          <Search className="size-5" aria-hidden />
        </button>
      </div>

      {expanded && (
        <div className="absolute inset-x-0 top-full z-50 mt-1 overflow-hidden rounded-md bg-popover text-popover-foreground shadow-raised ring-1 ring-foreground/10">
          <ul id={listId} role="listbox" aria-label={t("search")} className="max-h-[70vh] overflow-y-auto py-1">
            {options.map((o, i) => {
              const header = groupLabel[o.group] && options[i - 1]?.group !== o.group ? groupLabel[o.group] : null;
              return (
                <li key={o.key} role="presentation">
                  {header && (
                    <div role="presentation" className="flex items-center justify-between px-3 pt-2 pb-1 text-xs font-semibold text-muted-foreground">
                      {header}
                      {o.group === "recent" && (
                        <button
                          type="button"
                          tabIndex={-1}
                          // Keep focus in the input so the list stays open
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            clearSearchHistory();
                            setHistory([]);
                          }}
                          className="font-normal underline-offset-2 hover:underline"
                        >
                          {t("clearHistory")}
                        </button>
                      )}
                    </div>
                  )}
                  <div
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(o)}
                    onMouseEnter={() => setActive(i)}
                    className={cn("flex cursor-pointer items-center gap-2 px-3 py-2 text-sm", i === active && "bg-muted")}
                  >
                    {o.group === "recent" && <Clock className="size-4 text-muted-foreground" aria-hidden />}
                    {o.group === "query" && <Search className="size-4 text-muted-foreground" aria-hidden />}
                    {o.image && (
                      // eslint-disable-next-line @next/next/no-img-element -- tiny thumbnail, already sized SVG
                      <img src={o.image} alt="" className="size-8 rounded-sm bg-page object-cover" />
                    )}
                    <span className="truncate">{o.label}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </form>
  );
}
