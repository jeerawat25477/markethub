import { getLocale, getTranslations } from "next-intl/server";
import type { AdminReviewList } from "@repo/contracts";
import { AdminAction } from "@/components/admin/admin-action";
import { Empty, FilterTabs, PageTitle, Pager, SearchForm } from "@/components/admin/ui";
import { Stars } from "@/components/reviews/stars";
import { NoAccess } from "@/components/seller/no-access";
import { StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { oneOf, qs, str } from "@/lib/admin";
import { adminMetadata } from "@/lib/admin-meta";
import { formatDateTime } from "@/lib/orders";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

const STATUSES = ["visible", "hidden"] as const;
export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/reviews">) => adminMetadata(params, "navReviews");

export default async function AdminReviewsPage({ searchParams }: PageProps<"/[locale]/admin/reviews">) {
  await requireMe("/admin/reviews");
  const sp = await searchParams;
  const status = oneOf(sp.status, STATUSES);
  const q = str(sp.q);
  const list = await sellerGet<AdminReviewList>(`/api/admin/reviews?${qs({ status, q, page: pageParam(sp.page) })}`);
  if (!list) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();

  return (
    <>
      <PageTitle>{t("navReviews")}</PageTitle>
      <FilterTabs pathname="/admin/reviews" param="status" value={status} keep={{ q }} options={[{ value: undefined, label: t("all") }, ...STATUSES.map((s) => ({ value: s, label: t(`reviews.${s}`) }))]} />
      <SearchForm defaultValue={q} keep={{ status }} placeholder={t("reviews.search")} />
      {list.items.length === 0 ? (
        <Empty>{t("empty")}</Empty>
      ) : (
        <ul className="space-y-2">
          {list.items.map((r) => (
            <li key={r.id} className="rounded-lg border bg-surface p-4 text-sm" data-testid="admin-review" data-status={r.status}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p>
                    <Link href={`/p/${r.product.slug}`} className="font-medium hover:underline">
                      {r.product.title}
                    </Link>{" "}
                    <span className="text-muted-foreground">· {r.store}</span>
                  </p>
                  <Stars value={r.rating} label={t("reviews.stars", { count: r.rating })} />
                  <p className="whitespace-pre-line">{r.body}</p>
                  {r.sellerReply ? <p className="border-l-2 pl-2 text-muted-foreground">{r.sellerReply}</p> : null}
                  <p className="text-xs text-muted-foreground">
                    {r.author.name} · {r.author.email} · {formatDateTime(r.createdAt, locale)}
                  </p>
                  {r.hiddenReason ? <p className="text-destructive">{t("reviews.hiddenBecause", { reason: r.hiddenReason })}</p> : null}
                </div>
                <div className="flex flex-col items-end gap-2">
                  {r.status === "hidden" ? <StatusPill status="rejected" label={t("reviews.hidden")} /> : null}
                  {r.status === "visible" ? (
                    <AdminAction
                      path={`/api/admin/reviews/${r.id}/hide`}
                      label={t("reviews.hide")}
                      done={t("reviews.hiddenDone")}
                      testId="review-hide"
                      dialog={{ title: t("reviews.hideTitle"), body: t("reviews.hideBody"), confirm: t("reviews.hide"), reason: true }}
                    />
                  ) : (
                    <AdminAction path={`/api/admin/reviews/${r.id}/unhide`} label={t("reviews.unhide")} done={t("reviews.shownDone")} testId="review-unhide" />
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pager pathname="/admin/reviews" keep={{ status, q }} page={list.page} pageCount={list.pageCount} total={list.total} />
    </>
  );
}
