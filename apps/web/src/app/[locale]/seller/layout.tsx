import { getTranslations } from "next-intl/server";
import { SellerNav } from "@/components/seller/seller-nav";
import { getMe } from "@/lib/session";

/** Seller Center shell. Each page checks access itself (API 403 → <NoAccess/>); responses are private (proxy.ts). */
export default async function SellerLayout({ children }: LayoutProps<"/[locale]/seller">) {
  const t = await getTranslations("Seller");
  const me = await getMe();
  const seller = me?.user.role === "seller" || me?.user.role === "admin";
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:flex-row">
      {seller ? (
        <aside className="md:w-48 md:shrink-0 print:hidden">
          <p className="mb-2 px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("center")}</p>
          <SellerNav />
        </aside>
      ) : null}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
