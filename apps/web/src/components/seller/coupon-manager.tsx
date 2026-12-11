"use client";

import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { bahtToSatang, MAX_PERCENT_OFF, type SellerCouponDto } from "@repo/contracts";
import { FormError } from "@/components/auth/form-parts";
import { errorKey } from "@/components/seller/error-text";
import { Panel, primaryButton, secondaryButton, selectClass, smallButton, StatusPill } from "@/components/seller/ui";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRouter } from "@/i18n/navigation";
import { money } from "@/lib/catalog";
import { apiSend } from "@/lib/client-api";
import { formatDateTime } from "@/lib/orders";
import { useHydrated } from "@/lib/use-hydrated";

const inputClass = "h-10 rounded-lg border bg-background px-2.5 text-sm";
const STATE_STYLE = { active: "active", scheduled: "pending", expired: "archived", disabled: "draft", used_up: "archived" } as const;

/** datetime-local value (Bangkok time) ↔ ISO. */
const toLocalInput = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3_600_000).toISOString().slice(0, 16);
const fromLocalInput = (v: string) => new Date(`${v}:00+07:00`).toISOString();
const bahtOf = (satang: number) => (satang / 100).toFixed(2);

/** The store's coupons: a table plus one dialog to create or edit. */
export function CouponManager({ coupons }: { coupons: SellerCouponDto[] }) {
  const t = useTranslations("SellerCoupons");
  const locale = useLocale();
  const hydrated = useHydrated();
  const router = useRouter();
  const [editing, setEditing] = useState<SellerCouponDto | "new" | null>(null);

  async function toggle(c: SellerCouponDto) {
    const { error } = await apiSend("PATCH", `/api/seller/coupons/${c.id}`, { isActive: !c.isActive });
    if (error) return void toast.error(t("saveFailed"));
    router.refresh();
  }

  const valueText = (c: SellerCouponDto) =>
    c.kind === "percent"
      ? c.maxDiscount
        ? t("percentCapped", { percent: c.percentOff ?? 0, cap: money(c.maxDiscount, locale) })
        : t("percent", { percent: c.percentOff ?? 0 })
      : money(c.amountOff!, locale);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <button type="button" className={primaryButton} disabled={!hydrated} onClick={() => setEditing("new")} data-testid="new-coupon">
          {t("create")}
        </button>
      </header>
      <Panel>
        {coupons.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="divide-y" data-testid="coupon-list">
            {coupons.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3 text-sm" data-testid="coupon-row" data-code={c.code}>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold">{c.code}</span>
                    <StatusPill status={STATE_STYLE[c.state]} label={t(`state.${c.state}`)} />
                  </p>
                  <p>
                    {valueText(c)}
                    {c.minSpend.amount > 0 && ` · ${t("minSpend", { amount: money(c.minSpend, locale) })}`}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(c.startsAt, locale)} – {formatDateTime(c.endsAt, locale)} ·{" "}
                    {c.usageLimit === null ? t("usedUnlimited", { used: c.usedCount }) : t("used", { used: c.usedCount, limit: c.usageLimit })} ·{" "}
                    {t("perUser", { count: c.perUserLimit })}
                  </p>
                  {c.disabledReason ? (
                    <p className="text-destructive" data-testid="coupon-admin-reason">
                      {t("disabledByAdmin", { reason: c.disabledReason })}
                    </p>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <button type="button" className={smallButton} disabled={!hydrated} onClick={() => setEditing(c)}>
                    {t("edit")}
                  </button>
                  {c.disabledReason ? null : (
                    <button type="button" className={smallButton} disabled={!hydrated} onClick={() => toggle(c)}>
                      {c.isActive ? t("disable") : t("enable")}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          {editing !== null && <CouponForm coupon={editing === "new" ? null : editing} onDone={() => (setEditing(null), router.refresh())} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CouponForm({ coupon, onDone }: { coupon: SellerCouponDto | null; onDone: () => void }) {
  const t = useTranslations("SellerCoupons");
  const te = useTranslations("Seller.errors");
  const [kind, setKind] = useState<"percent" | "amount">(coupon?.kind ?? "amount");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Value fields are locked once the coupon has been used
  const locked = (coupon?.usedCount ?? 0) > 0;
  // Default window for a new coupon: from now for 30 days (read once, on open)
  const [defaults] = useState(() => ({ start: new Date().toISOString(), end: new Date(Date.now() + 30 * 86_400_000).toISOString() }));

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const str = (k: string) => String(f.get(k) ?? "").trim();
    // empty → null, not a price → NaN (caught below)
    const satang = (k: string) => (str(k) ? (bahtToSatang(str(k)) ?? Number.NaN) : null);
    const limit = str("usageLimit");
    const body: Record<string, unknown> = {
      startsAt: fromLocalInput(str("startsAt")),
      endsAt: fromLocalInput(str("endsAt")),
      usageLimit: limit ? Number(limit) : null,
      perUserLimit: Number(str("perUserLimit")),
    };
    if (!locked) {
      body.kind = kind;
      body.minSpendAmount = satang("minSpend") ?? 0;
      if (kind === "percent") {
        body.percentOff = Number(str("percentOff"));
        body.maxDiscountAmount = satang("maxDiscount");
        if (coupon) body.amountOff = null;
      } else {
        body.amountOff = satang("amountOff");
        if (coupon) Object.assign(body, { percentOff: null, maxDiscountAmount: null });
      }
      if ([body.minSpendAmount, body.amountOff, body.maxDiscountAmount].some((v) => v !== undefined && v !== null && Number.isNaN(v))) {
        return void setError(t("badMoney"));
      }
    }
    if (!coupon) body.code = str("code");
    setBusy(true);
    const res = coupon ? await apiSend("PATCH", `/api/seller/coupons/${coupon.id}`, body) : await apiSend("POST", "/api/seller/coupons", body);
    setBusy(false);
    if (res.error) return void setError(res.error.status === 422 && !res.error.code ? t("checkFields") : te(errorKey(res.error.code)));
    toast.success(coupon ? t("saved") : t("created"));
    onDone();
  }

  const field = "flex flex-col gap-1.5 text-sm";
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>{coupon ? t("editTitle", { code: coupon.code }) : t("createTitle")}</DialogTitle>
      </DialogHeader>
      {!coupon && (
        <label className={field}>
          <span className="font-medium">{t("code")}</span>
          <input name="code" required maxLength={20} className={`${inputClass} font-mono uppercase`} aria-describedby="code-hint" data-testid="coupon-code" />
          <span id="code-hint" className="text-xs text-muted-foreground">
            {t("codeHint")}
          </span>
        </label>
      )}
      {locked && <p className="rounded-md bg-muted px-3 py-2 text-xs">{t("lockedNote")}</p>}
      <fieldset disabled={locked} className="space-y-4">
        <label className={field}>
          <span className="font-medium">{t("kind")}</span>
          <select className={selectClass} value={kind} onChange={(e) => setKind(e.target.value as "percent" | "amount")} data-testid="coupon-kind">
            <option value="amount">{t("kindAmount")}</option>
            <option value="percent">{t("kindPercent")}</option>
          </select>
        </label>
        {kind === "percent" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={field}>
              <span className="font-medium">{t("percentOff")}</span>
              <input name="percentOff" type="number" min={1} max={MAX_PERCENT_OFF} required defaultValue={coupon?.percentOff ?? 10} className={inputClass} />
            </label>
            <label className={field}>
              <span className="font-medium">{t("maxDiscount")}</span>
              <input name="maxDiscount" inputMode="decimal" defaultValue={coupon?.maxDiscount ? bahtOf(coupon.maxDiscount.amount) : ""} className={inputClass} />
            </label>
          </div>
        ) : (
          <label className={field}>
            <span className="font-medium">{t("amountOff")}</span>
            <input name="amountOff" inputMode="decimal" required defaultValue={coupon?.amountOff ? bahtOf(coupon.amountOff.amount) : ""} className={inputClass} data-testid="coupon-amount" />
          </label>
        )}
        <label className={field}>
          <span className="font-medium">{t("minSpendLabel")}</span>
          <input name="minSpend" inputMode="decimal" defaultValue={coupon ? bahtOf(coupon.minSpend.amount) : "0"} className={inputClass} />
        </label>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={field}>
          <span className="font-medium">{t("startsAt")}</span>
          <input name="startsAt" type="datetime-local" required defaultValue={toLocalInput(coupon?.startsAt ?? defaults.start)} className={inputClass} />
        </label>
        <label className={field}>
          <span className="font-medium">{t("endsAt")}</span>
          <input
            name="endsAt"
            type="datetime-local"
            required
            defaultValue={toLocalInput(coupon?.endsAt ?? defaults.end)}
            className={inputClass}
          />
        </label>
        <label className={field}>
          <span className="font-medium">{t("usageLimit")}</span>
          <input name="usageLimit" type="number" min={1} defaultValue={coupon?.usageLimit ?? ""} placeholder={t("unlimited")} className={inputClass} />
        </label>
        <label className={field}>
          <span className="font-medium">{t("perUserLimit")}</span>
          <input name="perUserLimit" type="number" min={1} max={100} required defaultValue={coupon?.perUserLimit ?? 1} className={inputClass} />
        </label>
      </div>
      <FormError message={error} />
      <DialogFooter>
        <button type="submit" className={primaryButton} disabled={busy} data-testid="coupon-save">
          {coupon ? t("save") : t("create")}
        </button>
        <button type="button" className={secondaryButton} onClick={onDone}>
          {t("cancel")}
        </button>
      </DialogFooter>
    </form>
  );
}
