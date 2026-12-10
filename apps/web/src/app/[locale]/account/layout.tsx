import { getTranslations } from "next-intl/server";
import { AccountNav } from "@/components/account/account-nav";

/** Every page below calls requireMe(); responses are private, see proxy.ts. */
export default async function AccountLayout({ children }: LayoutProps<"/[locale]/account">) {
  const t = await getTranslations("Account");
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 md:flex-row">
      <aside className="md:w-52 md:shrink-0">
        <AccountNav label={t("nav")} />
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
