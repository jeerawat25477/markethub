"use client";

import { useTranslations } from "next-intl";
import { useSecondClock } from "@/hooks/use-browser";

function remaining(endsAt: string, now: number) {
  const ms = Math.max(0, new Date(endsAt).getTime() - now);
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { done: ms === 0, text: `${h}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` };
}

/** Ticks once a second. Renders a blank on the server so the clock never mismatches on hydration. */
export function DealCountdown({ endsAt, className }: { endsAt: string; className?: string }) {
  const t = useTranslations("Product");
  const seconds = useSecondClock();
  if (seconds === null) return <span className={className}>&nbsp;</span>;
  const r = remaining(endsAt, seconds * 1000);
  return (
    <span className={className} role="timer">
      {r.done ? t("dealEnded") : t("dealEndsIn", { time: r.text })}
    </span>
  );
}
