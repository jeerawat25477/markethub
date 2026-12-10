import { getTranslations } from "next-intl/server";
import type { HealthResponse } from "@repo/contracts";
import { API_INTERNAL_URL } from "@/lib/api";
import { cn } from "@/lib/utils";

const CHECK_ORDER = ["database", "redis", "storage", "worker"] as const;

async function fetchHealth(): Promise<HealthResponse | null> {
  try {
    // 503 still carries a body describing what is down
    const res = await fetch(`${API_INTERNAL_URL}/api/health`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    return (await res.json()) as HealthResponse;
  } catch {
    return null;
  }
}

export async function SystemStatus() {
  const [t, health] = await Promise.all([getTranslations("Status"), fetchHealth()]);

  if (!health) {
    return (
      <section role="alert" className="rounded-lg border border-destructive/40 bg-surface p-6 shadow-card">
        <h2 className="text-lg font-semibold text-destructive">{t("unreachable")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("unreachableHint")}</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="status-title" className="rounded-lg bg-surface p-6 shadow-card">
      <h2 id="status-title" className="text-lg font-semibold">
        {t("title")}
      </h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {CHECK_ORDER.map((name) => {
          const check = health.checks[name];
          const ok = check?.ok ?? false;
          return (
            <li key={name} data-check={name} data-ok={ok} className="flex items-center justify-between gap-3 rounded-md border p-3">
              <span className="font-medium">{t(`checks.${name}`)}</span>
              <span className={cn("flex items-center gap-2 text-sm", ok ? "text-success" : "text-destructive")}>
                <span aria-hidden className={cn("size-2 rounded-full", ok ? "bg-success" : "bg-destructive")} />
                {ok ? t("ok") : t("down")}
                {ok && check ? <span className="text-muted-foreground">· {t("latency", { ms: check.latencyMs })}</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function SystemStatusSkeleton() {
  return (
    <section aria-busy="true" className="rounded-lg bg-surface p-6 shadow-card">
      <div className="h-6 w-32 animate-pulse rounded bg-muted" />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {CHECK_ORDER.map((name) => (
          <div key={name} className="h-12 animate-pulse rounded-md bg-muted" />
        ))}
      </div>
    </section>
  );
}
