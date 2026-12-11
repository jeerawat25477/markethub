"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";
import { MAX_SELLER_IMAGE_BYTES, SELLER_IMAGE_TYPES } from "@repo/contracts";
import { FormError } from "@/components/auth/form-parts";
import { primaryButton, secondaryButton, selectClass, smallButton, textareaClass } from "@/components/seller/ui";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRouter } from "@/i18n/navigation";
import { apiSend } from "@/lib/client-api";
import { uploadFile } from "@/lib/upload";
import { useHydrated } from "@/lib/use-hydrated";
import { adminErrorKey } from "./admin-action";

/**
 * One field of an admin form. Values are converted before sending:
 * baht → satang, datetime (browser's local time) → ISO, empty optional text → null or left out.
 */
export type AdminField = {
  name: string;
  label: string;
  type: "text" | "textarea" | "number" | "baht" | "datetime" | "date" | "checkbox" | "select" | "image";
  /** Strings for text/select/date, numbers for number/baht (baht given in satang), ISO for datetime. */
  defaultValue?: string | number | boolean | null;
  required?: boolean;
  /** An empty value is sent as null instead of being left out. */
  nullable?: boolean;
  options?: { value: string; label: string }[];
  hint?: string;
  min?: number;
  max?: number;
  maxLength?: number;
  pattern?: string;
};

type Props = {
  path: string;
  method?: "POST" | "PATCH" | "PUT";
  /** Button that opens the form. */
  label: string;
  title: string;
  description?: string;
  submit: string;
  done: string;
  fields: AdminField[];
  testId?: string;
  variant?: "small" | "primary" | "secondary";
};

const inputClass = "h-10 rounded-lg border bg-background px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

/** ISO → "YYYY-MM-DDTHH:mm" in the browser's time zone, for <input type="datetime-local">. */
function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function initial(f: AdminField): string {
  const v = f.defaultValue;
  if (v === null || v === undefined || typeof v === "boolean") return "";
  if (f.type === "baht") return (Number(v) / 100).toFixed(2);
  if (f.type === "datetime") return toLocalInput(String(v));
  return String(v);
}

/** A button that opens a dialog form, sends it as JSON, then toasts and refreshes the page. */
export function AdminForm({ path, method = "POST", label, title, description, submit, done, fields, testId, variant = "small" }: Props) {
  const t = useTranslations("Admin");
  const router = useRouter();
  const hydrated = useHydrated();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = {};
    setError(null);
    setBusy(true);
    try {
      for (const f of fields) {
        if (f.type === "checkbox") {
          body[f.name] = form.get(f.name) === "on";
          continue;
        }
        if (f.type === "image") {
          const file = form.get(f.name);
          if (!(file instanceof File) || file.size === 0) {
            if (f.required) return void setError(t("errors.upload_missing"));
            continue;
          }
          if (!(SELLER_IMAGE_TYPES as readonly string[]).includes(file.type)) return void setError(t("errors.unsupported_type"));
          if (file.size > MAX_SELLER_IMAGE_BYTES) return void setError(t("errors.too_large"));
          const up = await uploadFile("banner", file);
          if ("error" in up) return void setError(t(`errors.${adminErrorKey(up.error)}`));
          body.key = up.key;
          continue;
        }
        const raw = String(form.get(f.name) ?? "").trim();
        if (raw === "") {
          if (f.nullable) body[f.name] = null;
          continue;
        }
        if (f.type === "number") body[f.name] = Number(raw);
        else if (f.type === "baht") body[f.name] = Math.round(Number(raw) * 100);
        else if (f.type === "datetime") body[f.name] = new Date(raw).toISOString();
        else body[f.name] = raw;
      }
      const { error } = await apiSend(method, path, body);
      if (error) return void setError(t(`errors.${adminErrorKey(error.code)}`));
      setOpen(false);
      toast.success(done);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const cls = variant === "primary" ? primaryButton : variant === "secondary" ? secondaryButton : smallButton;
  return (
    <>
      <button type="button" className={cls} disabled={!hydrated} onClick={() => (setError(null), setOpen(true))} data-testid={testId}>
        {label}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <form onSubmit={onSubmit} className="space-y-4" data-testid={testId ? `${testId}-form` : undefined}>
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              {description ? <DialogDescription>{description}</DialogDescription> : null}
            </DialogHeader>
            {fields.map((f) => {
              const fid = `${id}-${f.name}`;
              const common = { id: fid, name: f.name, required: f.required, "data-testid": testId ? `${testId}-${f.name}` : undefined };
              if (f.type === "checkbox") {
                return (
                  <label key={f.name} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" {...common} required={false} defaultChecked={Boolean(f.defaultValue)} className="size-4" />
                    {f.label}
                  </label>
                );
              }
              return (
                <div key={f.name} className="flex flex-col gap-1.5 text-sm">
                  <label htmlFor={fid} className="font-medium">
                    {f.label}
                    {f.required ? <span aria-hidden="true"> *</span> : null}
                  </label>
                  {f.type === "textarea" ? (
                    <textarea {...common} defaultValue={initial(f)} maxLength={f.maxLength} className={textareaClass} />
                  ) : f.type === "select" ? (
                    <select {...common} defaultValue={initial(f)} className={selectClass}>
                      {f.options?.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : f.type === "image" ? (
                    <input {...common} type="file" accept={SELLER_IMAGE_TYPES.join(",")} className="text-sm file:mr-3 file:rounded-md file:border file:bg-muted file:px-3 file:py-1.5" />
                  ) : (
                    <input
                      {...common}
                      type={f.type === "baht" || f.type === "number" ? "number" : f.type === "datetime" ? "datetime-local" : f.type === "date" ? "date" : "text"}
                      inputMode={f.type === "baht" ? "decimal" : f.type === "number" ? "numeric" : undefined}
                      step={f.type === "baht" ? "0.01" : f.type === "number" ? "1" : undefined}
                      min={f.min}
                      max={f.max}
                      maxLength={f.maxLength}
                      pattern={f.pattern}
                      defaultValue={initial(f)}
                      className={inputClass}
                    />
                  )}
                  {f.hint ? <p className="text-xs text-muted-foreground">{f.hint}</p> : null}
                </div>
              );
            })}
            <FormError message={error} />
            <DialogFooter>
              <button type="button" className={secondaryButton} onClick={() => setOpen(false)}>
                {t("cancel")}
              </button>
              <button type="submit" className={primaryButton} disabled={busy} data-testid={testId ? `${testId}-submit` : undefined}>
                {busy ? t("saving") : submit}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
