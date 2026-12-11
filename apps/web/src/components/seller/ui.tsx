import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export const primaryButton =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-cta px-5 text-sm font-semibold text-cta-foreground hover:bg-cta-hover focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60";
export const secondaryButton =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-full border bg-background px-5 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60";
export const smallButton =
  "inline-flex h-8 items-center justify-center gap-1 rounded-md border bg-background px-3 text-xs font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";
export const selectClass = "h-10 rounded-lg border bg-background px-2.5 text-sm";
export const textareaClass = "min-h-24 rounded-lg border bg-background px-2.5 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring";

export function Panel({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border bg-surface p-5", className)}>
      {title || action ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title ? <h2 className="text-lg font-semibold">{title}</h2> : <span />}
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

const STATUS_STYLE: Record<string, string> = {
  active: "bg-success/10 text-success",
  approved: "bg-success/10 text-success",
  completed: "bg-success/10 text-success",
  draft: "bg-muted text-muted-foreground",
  pending: "bg-amber-100 text-amber-900",
  queued: "bg-amber-100 text-amber-900",
  processing: "bg-amber-100 text-amber-900",
  archived: "bg-muted text-muted-foreground line-through",
  rejected: "bg-destructive/10 text-destructive",
  failed: "bg-destructive/10 text-destructive",
};

export function StatusPill({ status, label }: { status: string; label: string }) {
  return (
    <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", STATUS_STYLE[status] ?? "bg-muted")} data-status={status}>
      {label}
    </span>
  );
}
