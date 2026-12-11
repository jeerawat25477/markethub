import { getLocale, getTranslations } from "next-intl/server";
import type { FailedJobList, QueueOverview } from "@repo/contracts";
import { AdminAction } from "@/components/admin/admin-action";
import { PageTitle, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Panel } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { str } from "@/lib/admin";
import { adminMetadata } from "@/lib/admin-meta";
import { formatDateTime } from "@/lib/orders";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";
import { cn } from "@/lib/utils";

const COUNTS = ["waiting", "active", "delayed", "failed", "completed"] as const;
export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/queues">) => adminMetadata(params, "navQueues");

export default async function AdminQueuesPage({ searchParams }: PageProps<"/[locale]/admin/queues">) {
  await requireMe("/admin/queues");
  const overview = await sellerGet<QueueOverview>("/api/admin/queues");
  if (!overview) return <NoAccess kind="admin" />;
  const names = overview.queues.map((q) => q.name);
  const asked = str((await searchParams).queue);
  const open = names.includes(asked) ? asked : overview.queues.find((q) => q.counts.failed > 0)?.name;
  const failed = open ? await sellerGet<FailedJobList>(`/api/admin/queues/${open}/failed`) : null;
  const t = await getTranslations("Admin");
  const locale = await getLocale();

  return (
    <>
      <PageTitle>{t("navQueues")}</PageTitle>
      <div className={tableWrap}>
        <table className={tableClass} data-testid="queue-table">
          <thead>
            <tr>
              <th>{t("queues.queue")}</th>
              {COUNTS.map((c) => (
                <th key={c} className="text-right">
                  {t(`queues.${c}`)}
                </th>
              ))}
              <th>{t("queues.schedules")}</th>
            </tr>
          </thead>
          <tbody>
            {overview.queues.map((q) => (
              <tr key={q.name} data-testid="queue-row" data-queue={q.name}>
                <td>
                  <Link href={{ pathname: "/admin/queues", query: { queue: q.name } }} className="font-mono hover:underline">
                    {q.name}
                  </Link>
                </td>
                {COUNTS.map((c) => (
                  <td key={c} className={cn("text-right tabular-nums", c === "failed" && q.counts.failed > 0 && "font-semibold text-deal")}>
                    {q.counts[c]}
                  </td>
                ))}
                <td className="text-xs">
                  {q.schedulers.length
                    ? q.schedulers.map((s) => (
                        <span key={s.key} className="block">
                          <span className="font-mono">{s.key}</span> {s.pattern ? `(${s.pattern})` : ""}
                          {s.next ? ` → ${formatDateTime(s.next, locale)}` : ""}
                        </span>
                      ))
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Panel title={t("queues.outbox")}>
        <p className="text-sm">
          {t("queues.outboxLine", { pending: overview.outbox.pending, failed: overview.outbox.failed })}
          {overview.outbox.oldestPendingAt ? ` · ${t("queues.oldest", { date: formatDateTime(overview.outbox.oldestPendingAt, locale) })}` : ""}
        </p>
      </Panel>
      {open && failed ? (
        <Panel
          title={t("queues.failedIn", { queue: open, count: failed.total })}
          action={
            failed.total > 0 ? (
              <AdminAction
                path={`/api/admin/queues/${open}/retry-failed`}
                label={t("queues.retryAll")}
                done={t("queues.retried")}
                testId="retry-all"
                dialog={{ title: t("queues.retryAllTitle", { queue: open, count: failed.total }), body: t("queues.retryAllBody"), confirm: t("queues.retryAll") }}
              />
            ) : null
          }
        >
          {failed.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("queues.noFailed")}</p>
          ) : (
            <ul className="divide-y text-sm">
              {failed.items.map((j) => (
                <li key={j.id} className="flex flex-wrap items-start justify-between gap-3 py-2" data-testid="failed-job">
                  <div className="min-w-0 flex-1">
                    <p>
                      <span className="font-mono">{j.name}</span> <span className="text-muted-foreground">#{j.id}</span> ·{" "}
                      {t("queues.attempts", { count: j.attempts })}
                      {j.failedAt ? ` · ${formatDateTime(j.failedAt, locale)}` : ""}
                    </p>
                    <p className="text-deal">{j.reason}</p>
                    <p className="font-mono text-xs break-all text-muted-foreground">{j.data}</p>
                  </div>
                  <AdminAction path={`/api/admin/queues/${open}/jobs/${encodeURIComponent(j.id)}/retry`} label={t("queues.retry")} done={t("queues.retried")} testId="retry-job" />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      ) : (
        <p className="text-sm text-muted-foreground">{t("queues.allGood")}</p>
      )}
    </>
  );
}
