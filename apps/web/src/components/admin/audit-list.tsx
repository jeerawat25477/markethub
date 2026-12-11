import { getTranslations } from "next-intl/server";
import type { AuditEntryDto } from "@repo/contracts";
import { formatDateTime } from "@/lib/orders";

/** Audit rows: who, what, when, and the recorded details. */
export async function AuditListView({ items, locale }: { items: AuditEntryDto[]; locale: string }) {
  const t = await getTranslations("Admin");
  return (
    <ul className="divide-y text-sm" data-testid="audit-list">
      {items.map((e) => (
        <li key={e.id} className="grid gap-1 py-2 sm:grid-cols-[11rem_1fr]" data-testid="audit-row" data-action={e.action}>
          <span className="text-muted-foreground tabular-nums">{formatDateTime(e.createdAt, locale)}</span>
          <div className="min-w-0">
            <p>
              <span className="font-mono text-xs font-semibold">{e.action}</span>{" "}
              <span className="text-muted-foreground">
                {e.entity}:{e.entityId.slice(0, 8)} · {e.actor ? `${e.actor.name} (${e.actor.email})` : t("audit.system")}
              </span>
            </p>
            {Object.keys(e.data).length ? <p className="font-mono text-xs break-all text-muted-foreground">{JSON.stringify(e.data)}</p> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
