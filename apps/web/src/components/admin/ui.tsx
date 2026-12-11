import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { query } from "@/lib/admin";
import { cn } from "@/lib/utils";

type Q = Record<string, string | number | undefined | null>;

export const tableWrap = "overflow-x-auto rounded-lg border bg-surface";
export const tableClass = "w-full min-w-[40rem] text-sm [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-medium [&_th]:text-muted-foreground [&_tbody_tr]:border-t";

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">{children}</h1>
      {action}
    </header>
  );
}

/** Filter chips that keep the other filters (and reset the page). */
export async function FilterTabs({ pathname, param, value, options, keep = {} }: {
  pathname: string;
  param: string;
  value: string | undefined;
  options: { value: string | undefined; label: string; count?: number }[];
  keep?: Q;
}) {
  const t = await getTranslations("Admin");
  return (
    <nav aria-label={t("filter")} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const active = (o.value ?? "") === (value ?? "");
        return (
          <Link
            key={o.value ?? "all"}
            href={{ pathname, query: query({ ...keep, [param]: o.value }) }}
            aria-current={active ? "page" : undefined}
            className={cn("rounded-full border px-3 py-1 text-sm hover:bg-muted", active && "bg-surface font-semibold shadow-sm")}
            data-testid={`tab-${o.value ?? "all"}`}
          >
            {o.label}
            {o.count !== undefined ? <span className="ml-1 text-muted-foreground">({o.count})</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

/** A plain GET search form: works before JavaScript loads. */
export async function SearchForm({ defaultValue, keep = {}, placeholder }: { defaultValue: string; keep?: Q; placeholder: string }) {
  const t = await getTranslations("Admin");
  return (
    <form role="search" className="flex gap-2">
      {Object.entries(keep).map(([k, v]) => (v === undefined || v === null || v === "" ? null : <input key={k} type="hidden" name={k} value={String(v)} />))}
      <label className="sr-only" htmlFor="admin-q">
        {t("search")}
      </label>
      <input
        id="admin-q"
        name="q"
        type="search"
        defaultValue={defaultValue}
        placeholder={placeholder}
        maxLength={100}
        className="h-10 w-full max-w-sm rounded-lg border bg-background px-3 text-sm"
        data-testid="admin-search"
      />
      <button type="submit" className="h-10 rounded-lg border bg-background px-4 text-sm font-medium hover:bg-muted">
        {t("search")}
      </button>
    </form>
  );
}

export async function Pager({ pathname, keep = {}, page, pageCount, total }: { pathname: string; keep?: Q; page: number; pageCount: number; total: number }) {
  const t = await getTranslations("Admin");
  return (
    <nav className="flex items-center justify-between gap-3 text-sm" aria-label={t("pagination")}>
      {page > 1 ? <Link href={{ pathname, query: query({ ...keep, page: page - 1 }) }}>{t("previous")}</Link> : <span />}
      <span className="text-muted-foreground">{t("pageOf", { page, count: pageCount, total })}</span>
      {page < pageCount ? <Link href={{ pathname, query: query({ ...keep, page: page + 1 }) }}>{t("next")}</Link> : <span />}
    </nav>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed bg-surface px-4 py-10 text-center text-sm text-muted-foreground">{children}</p>;
}

/** Label/value rows for detail pages. */
export function Facts({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-1.5 text-sm">
      {rows.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
