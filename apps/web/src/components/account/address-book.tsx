"use client";

import { MAX_ADDRESSES, type AddressDto, type GeoArea } from "@repo/contracts";
import { MapPin } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/auth/form-parts";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatArea } from "@/lib/address";
import { authErrorKey } from "@/lib/auth-errors";
import { apiSend } from "@/lib/client-api";
import { formatPhone, isThaiPhone, normalizePhone } from "@/lib/phone";
import { Link } from "@/i18n/navigation";
import { AreaPicker } from "./area-picker";

const primaryButton =
  "h-10 rounded-full bg-cta px-5 text-sm font-semibold text-cta-foreground hover:bg-cta-hover focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60";
const secondaryButton =
  "h-10 rounded-full border bg-background px-5 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60";
const textButton = "text-sm text-link underline underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60";

type Editing = { mode: "create" } | { mode: "edit"; address: AddressDto } | null;

/** `backHref`: a checkout page to return to once an address is added. */
export function AddressBook({ initial, backHref }: { initial: AddressDto[]; backHref?: string }) {
  const t = useTranslations("Account");
  const te = useTranslations("Auth.errors");
  const ta = useTranslations("Address");
  const locale = useLocale();
  const [addresses, setAddresses] = useState(initial);
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<AddressDto | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const full = addresses.length >= MAX_ADDRESSES;

  async function reload() {
    const { data } = await apiSend<AddressDto[]>("GET", "/api/account/addresses");
    if (data) setAddresses(data);
  }

  async function setDefault(address: AddressDto) {
    setBusy(address.id);
    const { data, error } = await apiSend<AddressDto[]>("POST", `/api/account/addresses/${address.id}/default`);
    setBusy(null);
    if (error) return toast.error(te(authErrorKey(error)));
    setAddresses(data);
    toast.success(t("defaultSet"));
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(deleting.id);
    const { data, error } = await apiSend<AddressDto[]>("DELETE", `/api/account/addresses/${deleting.id}`);
    setBusy(null);
    setDeleting(null);
    if (error) return toast.error(te(authErrorKey(error)));
    setAddresses(data);
    toast.success(t("deleted"));
  }

  return (
    <div className="flex flex-col gap-4">
      {backHref && (
        <Link href={backHref} className="self-start text-sm font-medium underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-ring" data-testid="back-to-checkout">
          ← {ta("backToCheckout")}
        </Link>
      )}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("addressesTitle")}</h1>
          <p className="text-sm text-muted-foreground" data-testid="address-count">
            {t("addressCount", { count: addresses.length, max: MAX_ADDRESSES })}
          </p>
        </div>
        <button type="button" onClick={() => setEditing({ mode: "create" })} disabled={full} className={primaryButton}>
          {t("addAddress")}
        </button>
      </header>
      {full ? <p className="text-sm text-muted-foreground">{te("addressLimit")}</p> : null}

      {addresses.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed bg-surface px-4 py-10 text-center">
          <MapPin className="size-8 text-muted-foreground" aria-hidden />
          <p className="font-semibold">{t("noAddresses")}</p>
          <p className="text-sm text-muted-foreground">{t("noAddressesBody")}</p>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {addresses.map((a) => (
            <li key={a.id} data-testid="address-card" data-default={a.isDefault} className="flex flex-col gap-2 rounded-lg border bg-surface p-4 text-sm">
              <div className="flex items-center gap-2">
                {a.isDefault ? <span className="rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-link">{t("default")}</span> : null}
                {a.label ? <span className="text-xs text-muted-foreground">{a.label}</span> : null}
              </div>
              <p className="font-semibold">{a.recipientName}</p>
              <address className="not-italic">
                {a.line1}
                {a.line2 ? <>, {a.line2}</> : null}
                <br />
                {formatArea(a.area, locale)}
              </address>
              <p>{formatPhone(a.phone)}</p>
              <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-2">
                <button type="button" className={textButton} onClick={() => setEditing({ mode: "edit", address: a })}>
                  {t("edit")}
                </button>
                <button type="button" className={textButton} onClick={() => setDeleting(a)}>
                  {t("delete")}
                </button>
                {!a.isDefault ? (
                  <button type="button" className={textButton} disabled={busy === a.id} onClick={() => setDefault(a)}>
                    {t("setDefault")}
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {editing ? (
            <AddressForm
              key={editing.mode === "edit" ? editing.address.id : "new"}
              editing={editing}
              onDone={async () => {
                setEditing(null);
                await reload();
                toast.success(t("addressSaved"));
              }}
              onCancel={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("deleteTitle")}</DialogTitle>
            <DialogDescription>{t("deleteBody", { name: deleting?.recipientName ?? "" })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" className={secondaryButton} onClick={() => setDeleting(null)}>
              {t("cancel")}
            </button>
            <button type="button" className={primaryButton} disabled={busy !== null} onClick={confirmDelete}>
              {t("confirmDelete")}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AddressForm({ editing, onDone, onCancel }: { editing: NonNullable<Editing>; onDone: () => void; onCancel: () => void }) {
  const t = useTranslations("Account");
  const te = useTranslations("Auth.errors");
  const current = editing.mode === "edit" ? editing.address : null;
  const [area, setArea] = useState<GeoArea | null>(current?.area ?? null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [areaError, setAreaError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const phone = normalizePhone(String(form.get("phone") ?? ""));
    const phoneBad = !isThaiPhone(phone);
    setPhoneError(phoneBad ? t("phoneInvalid") : null);
    setAreaError(area ? null : t("areaRequired"));
    if (phoneBad || !area) return;
    const body = {
      label: String(form.get("label") ?? "").trim() || null,
      recipientName: String(form.get("recipientName") ?? "").trim(),
      phone,
      line1: String(form.get("line1") ?? "").trim(),
      line2: String(form.get("line2") ?? "").trim() || null,
      subdistrictId: area.subdistrictId,
      postalCode: area.postalCode,
    };
    setPending(true);
    setError(null);
    const { error } = current
      ? await apiSend("PATCH", `/api/account/addresses/${current.id}`, body)
      : await apiSend("POST", "/api/account/addresses", { ...body, isDefault: form.get("isDefault") === "on" });
    setPending(false);
    if (error) {
      setError(te(authErrorKey(error)));
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{current ? t("editAddress") : t("addAddress")}</DialogTitle>
      </DialogHeader>
      <Field label={t("recipientName")} name="recipientName" defaultValue={current?.recipientName} autoComplete="name" required maxLength={100} />
      <Field
        label={t("phone")}
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        defaultValue={current ? formatPhone(current.phone) : ""}
        hint={t("phoneHint")}
        error={phoneError}
        required
      />
      <Field label={t("line1")} name="line1" defaultValue={current?.line1} autoComplete="address-line1" required maxLength={200} />
      <Field label={t("line2")} name="line2" defaultValue={current?.line2 ?? ""} autoComplete="address-line2" maxLength={200} />
      <AreaPicker value={area} onChange={setArea} error={areaError} />
      <Field label={t("label")} name="label" defaultValue={current?.label ?? ""} hint={t("labelHint")} maxLength={30} />
      {!current ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isDefault" className="size-4 accent-primary" />
          {t("makeDefault")}
        </label>
      ) : null}
      <FormError message={error} />
      <DialogFooter>
        <button type="button" className={secondaryButton} onClick={onCancel}>
          {t("cancel")}
        </button>
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? t("saving") : t("save")}
        </button>
      </DialogFooter>
    </form>
  );
}
