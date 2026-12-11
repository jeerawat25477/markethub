import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { AdminApplicationList } from "@repo/contracts";
import { ApplicationActions } from "@/components/admin/application-actions";
import { NoAccess } from "@/components/seller/no-access";
import { StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/orders";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";
import { cn } from "@/lib/utils";

const STATUSES = ["pending", "approved", "rejected"] as const;
type Status = (typeof STATUSES)[number];

export async function generateMetadata({ params }: PageProps<"/[locale]/admin/seller-applications">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Admin" });
  return { title: t("applicationsTitle"), robots: { index: false } };
}

export default async function SellerApplicationsPage({ searchParams }: PageProps<"/[locale]/admin/seller-applications">) {
  await requireMe("/admin/seller-applications");
  const t = await getTranslations("Admin");
  const ts = await getTranslations("Sell");
  const locale = await getLocale();
  const sp = await searchParams;
  const status: Status = STATUSES.includes(sp.status as Status) ? (sp.status as Status) : "pending";
  const page = pageParam(sp.page);
  const list = await sellerGet<AdminApplicationList>(`/api/admin/seller-applications?status=${status}&page=${page}`);
  if (!list) return <NoAccess kind="admin" />;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("applicationsTitle")}</h1>
      <nav aria-label={t("filter")} className="flex gap-2">
        {STATUSES.map((s) => (
          <Link
            key={s}
            href={{ pathname: "/admin/seller-applications", query: { status: s } }}
            aria-current={s === status ? "page" : undefined}
            className={cn("rounded-full border px-3 py-1 text-sm hover:bg-muted", s === status && "bg-surface font-semibold shadow-sm")}
          >
            {t(`status.${s}`)}
          </Link>
        ))}
      </nav>
      {list.items.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-surface px-4 py-10 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="space-y-3">
          {list.items.map((a) => (
            <li key={a.id} className="rounded-lg border bg-surface p-4 text-sm" data-testid="application-row" data-slug={a.storeSlug}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="font-semibold">
                    {a.storeName} <span className="font-normal text-muted-foreground">/{a.storeSlug}</span>
                  </p>
                  <p className="text-muted-foreground">
                    {a.applicant.name} · {a.applicant.email} · {a.contactPhone} · {ts(a.businessType)}
                  </p>
                  {a.description ? <p className="max-w-prose whitespace-pre-line">{a.description}</p> : null}
                  <p className="text-xs text-muted-foreground">{t("submittedAt", { date: formatDateTime(a.createdAt, locale) })}</p>
                  {a.rejectReason ? <p className="text-destructive">{t("reasonShown", { reason: a.rejectReason })}</p> : null}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <StatusPill status={a.status} label={t(`status.${a.status}`)} />
                  {a.status === "pending" ? <ApplicationActions id={a.id} storeName={a.storeName} /> : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.pageCount > 1 && (
        <nav className="flex items-center justify-between text-sm" aria-label={t("pagination")}>
          {list.page > 1 ? <Link href={{ pathname: "/admin/seller-applications", query: { status, page: list.page - 1 } }}>{t("previous")}</Link> : <span />}
          <span>{t("page", { page: list.page, count: list.pageCount })}</span>
          {list.page < list.pageCount ? <Link href={{ pathname: "/admin/seller-applications", query: { status, page: list.page + 1 } }}>{t("next")}</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
