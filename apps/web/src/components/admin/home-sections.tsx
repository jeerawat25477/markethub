"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import type { HomeSection } from "@repo/contracts";
import { primaryButton, smallButton } from "@/components/seller/ui";
import { useRouter } from "@/i18n/navigation";
import { apiSend } from "@/lib/client-api";
import { useHydrated } from "@/lib/use-hydrated";
import { adminErrorKey } from "./admin-action";

/** Order the home page sections with up/down buttons, switch each on or off, then save all at once. */
export function HomeSectionsEditor({ initial }: { initial: HomeSection[] }) {
  const t = useTranslations("Admin");
  const router = useRouter();
  const hydrated = useHydrated();
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(items) !== JSON.stringify(initial);

  function move(i: number, by: -1 | 1) {
    const next = [...items];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    setItems(next);
  }

  async function save() {
    setBusy(true);
    const { error } = await apiSend("PUT", "/api/admin/home/sections", { items });
    setBusy(false);
    if (error) return void toast.error(t(`errors.${adminErrorKey(error.code)}`));
    toast.success(t("saved"));
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <ol className="divide-y rounded-lg border bg-surface" data-testid="home-sections">
        {items.map((s, i) => (
          <li key={s.key} className="flex items-center gap-3 px-3 py-2 text-sm" data-testid="home-section" data-key={s.key}>
            <span className="w-5 text-muted-foreground">{i + 1}</span>
            <label className="flex flex-1 items-center gap-2">
              <input
                type="checkbox"
                className="size-4"
                checked={s.enabled}
                onChange={(e) => setItems(items.map((x) => (x.key === s.key ? { ...x, enabled: e.target.checked } : x)))}
                data-testid={`section-toggle-${s.key}`}
              />
              <span className={s.enabled ? "font-medium" : "text-muted-foreground line-through"}>{t(`home.section.${s.key}`)}</span>
            </label>
            <button type="button" className={smallButton} disabled={!hydrated || i === 0} onClick={() => move(i, -1)} aria-label={t("moveUp", { name: t(`home.section.${s.key}`) })}>
              ↑
            </button>
            <button
              type="button"
              className={smallButton}
              disabled={!hydrated || i === items.length - 1}
              onClick={() => move(i, 1)}
              aria-label={t("moveDown", { name: t(`home.section.${s.key}`) })}
            >
              ↓
            </button>
          </li>
        ))}
      </ol>
      <button type="button" className={primaryButton} disabled={!hydrated || busy || !dirty} onClick={save} data-testid="home-sections-save">
        {busy ? t("saving") : t("save")}
      </button>
    </div>
  );
}
