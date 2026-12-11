"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import type { UserRole } from "@repo/contracts";
import { selectClass, smallButton } from "@/components/seller/ui";
import { useRouter } from "@/i18n/navigation";
import { apiSend } from "@/lib/client-api";
import { useHydrated } from "@/lib/use-hydrated";
import { adminErrorKey } from "./admin-action";

const ROLES: UserRole[] = ["customer", "seller", "admin"];

export function RoleForm({ userId, role }: { userId: string; role: UserRole }) {
  const t = useTranslations("Admin");
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next = String(new FormData(e.currentTarget).get("role")) as UserRole;
    if (next === role) return;
    setBusy(true);
    const { error } = await apiSend("PATCH", `/api/admin/users/${userId}/role`, { role: next });
    setBusy(false);
    if (error) return void toast.error(t(`errors.${adminErrorKey(error.code)}`));
    toast.success(t("users.roleChanged", { role: t(`roles.${next}`) }));
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex items-end gap-2">
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{t("users.role")}</span>
        <select name="role" defaultValue={role} className={selectClass} data-testid="role-select">
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {t(`roles.${r}`)}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className={smallButton + " h-10"} disabled={busy || !hydrated} data-testid="role-save">
        {t("users.saveRole")}
      </button>
    </form>
  );
}
