import { getTranslations } from "next-intl/server";
import { AdminNav } from "@/components/admin/admin-nav";
import { getMe } from "@/lib/session";

/** Admin shell. Each page checks access itself (API 403 → <NoAccess/>); responses are private (proxy.ts). */
export default async function AdminLayout({ children }: LayoutProps<"/[locale]/admin">) {
  const t = await getTranslations("Admin");
  const me = await getMe();
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 md:flex-row">
      {me?.user.role === "admin" ? (
        <aside className="md:w-48 md:shrink-0 print:hidden">
          <p className="mb-2 px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("area")}</p>
          <AdminNav />
        </aside>
      ) : null}
      <div className="min-w-0 flex-1 space-y-4">{children}</div>
    </div>
  );
}
