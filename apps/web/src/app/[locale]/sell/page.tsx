import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import type { MyApplicationResponse } from "@repo/contracts";
import { ApplyForm } from "@/components/sell/apply-form";
import { Panel, StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/navigation";
import { apiGet } from "@/lib/api";
import { formatDateTime } from "@/lib/orders";
import { getMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/sell">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Sell" });
  return { title: t("title"), description: t("lead") };
}

/** "Sell with us": what selling involves, and the application form or its status. Private (proxy.ts). */
export default async function SellPage() {
  await connection();
  const t = await getTranslations("Sell");
  const locale = await getLocale();
  const me = await getMe();
  const mine = me ? await apiGet<MyApplicationResponse>("/api/seller-applications/mine", { auth: true }) : null;
  const app = mine?.application ?? null;

  let body;
  if (!me) {
    body = (
      <div className="flex flex-wrap gap-3">
        <Link
          href={{ pathname: "/sign-up", query: { next: getPathname({ href: "/sell", locale }) } }}
          className="rounded-full bg-cta px-5 py-2 text-sm font-semibold text-cta-foreground hover:bg-cta-hover"
        >
          {t("signUpToSell")}
        </Link>
        <Link href={{ pathname: "/sign-in", query: { next: getPathname({ href: "/sell", locale }) } }} className="rounded-full border px-5 py-2 text-sm font-medium hover:bg-muted">
          {t("signInToSell")}
        </Link>
      </div>
    );
  } else if (mine?.store) {
    body = (
      <div data-testid="sell-approved">
        <p className="mb-3">{t("youHaveStore", { name: mine.store.name })}</p>
        <Link href="/seller" className="rounded-full bg-cta px-5 py-2 text-sm font-semibold text-cta-foreground hover:bg-cta-hover">
          {t("openSellerCenter")}
        </Link>
      </div>
    );
  } else if (app?.status === "pending") {
    body = (
      <div className="space-y-2 text-sm" data-testid="sell-pending">
        <StatusPill status="pending" label={t("statusPending")} />
        <p>{t("pendingBody", { name: app.storeName, date: formatDateTime(app.createdAt, locale, false) })}</p>
      </div>
    );
  } else if (!me.user.emailVerified) {
    body = <p className="text-sm">{t("verifyFirst")}</p>;
  } else {
    body = (
      <div className="space-y-4">
        {app?.status === "rejected" ? (
          <div role="status" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm" data-testid="sell-rejected">
            <p className="font-medium">{t("rejectedTitle")}</p>
            <p>{t("rejectedReason", { reason: app.rejectReason ?? "" })}</p>
          </div>
        ) : null}
        <ApplyForm previous={app} />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("lead")}</p>
      </header>
      <ol className="grid gap-3 sm:grid-cols-3">
        {(["step1", "step2", "step3"] as const).map((step, i) => (
          <li key={step} className="rounded-lg border bg-surface p-4 text-sm">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">{i + 1}</span>
            {t(step)}
          </li>
        ))}
      </ol>
      <Panel title={t("applyTitle")}>{body}</Panel>
    </div>
  );
}
