"use client";

import type { GeoArea } from "@repo/contracts";
import { useLocale, useTranslations } from "next-intl";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Input } from "@/components/ui/input";
import { formatArea } from "@/lib/address";
import { apiSend } from "@/lib/client-api";
import { cn } from "@/lib/utils";

const DEBOUNCE_MS = 200;

/**
 * ARIA combobox over /api/geo/search: type a subdistrict, district, province or postal
 * code, pick one, and the district, province and postal code come with it.
 */
export function AreaPicker({ value, onChange, error }: { value: GeoArea | null; onChange: (area: GeoArea | null) => void; error?: string | null }) {
  const t = useTranslations("Account");
  const locale = useLocale();
  const id = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeoArea[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef("");

  function search(q: string) {
    setQuery(q);
    setActive(-1);
    clearTimeout(timer.current);
    const term = q.trim();
    latest.current = term;
    if (!term) {
      setResults([]);
      setOpen(false);
      return;
    }
    setLoading(true);
    setOpen(true);
    timer.current = setTimeout(async () => {
      const { data } = await apiSend<GeoArea[]>("GET", `/api/geo/search?q=${encodeURIComponent(term)}`);
      if (latest.current !== term) return; // a newer query is on its way
      setResults(data ?? []);
      setLoading(false);
    }, DEBOUNCE_MS);
  }

  function pick(area: GeoArea) {
    onChange(area);
    setOpen(false);
    setQuery("");
    setResults([]);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" && results.length) {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp" && results.length) {
      e.preventDefault();
      setActive((i) => (i <= 0 ? results.length - 1 : i - 1));
    } else if (e.key === "Enter" && open && active >= 0 && results[active]) {
      e.preventDefault();
      pick(results[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const labelId = `${id}-label`;
  const listId = `${id}-list`;
  const errorId = `${id}-error`;

  if (value) {
    return (
      <div className="flex flex-col gap-1.5">
        <span id={labelId} className="text-sm font-medium">
          {t("area")}
        </span>
        <div className="flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-sm" data-testid="area-selected">
          <span>{formatArea(value, locale)}</span>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="shrink-0 text-link underline underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {t("areaChange")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col gap-1.5">
      <label id={labelId} htmlFor={`${id}-input`} className="text-sm font-medium">
        {t("area")}
      </label>
      <Input
        id={`${id}-input`}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        value={query}
        onChange={(e) => search(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={t("areaPlaceholder")}
        autoComplete="off"
        className="h-10 bg-background"
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-labelledby={labelId}
          className="absolute top-full z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border bg-popover p-1 text-sm shadow-md"
        >
          {loading && results.length === 0 ? (
            <li className="px-2 py-1.5 text-muted-foreground">{t("areaSearching")}</li>
          ) : results.length === 0 ? (
            <li className="px-2 py-1.5 text-muted-foreground">{t("areaNone")}</li>
          ) : (
            results.map((area, i) => (
              <li
                key={area.subdistrictId}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(area)}
                className={cn("cursor-pointer rounded-md px-2 py-1.5", i === active ? "bg-muted" : "hover:bg-muted")}
              >
                {formatArea(area, locale)}
              </li>
            ))
          )}
        </ul>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
