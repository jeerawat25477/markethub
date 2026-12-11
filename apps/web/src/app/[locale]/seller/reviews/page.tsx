import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { SellerReviewList } from "@repo/contracts";
import { Stars } from "@/components/reviews/stars";
import { ReplyForm } from "@/components/seller/after-sales";
import { NoAccess } from "@/components/seller/no-access";
import { Panel } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/orders";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";
import { cn } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/[locale]/seller/reviews">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "SellerReviews" });
  return { title: t("title"), robots: { index: false } };
}

export default async function SellerReviewsPage({ searchParams }: PageProps<"/[locale]/seller/reviews">) {
  await requireMe("/seller/reviews");
  const sp = await searchParams;
  const unanswered = sp.show !== "all";
  const page = pageParam(sp.page);
  const data = await sellerGet<SellerReviewList>(`/api/seller/reviews?page=${page}${unanswered ? "&unanswered=true" : ""}`);
  if (!data) return <NoAccess kind="seller" />;
  const t = await getTranslations("SellerReviews");
  const tr = await getTranslations("Reviews");
  const locale = await getLocale();
  const tabs = [
    { key: "unanswered", label: t("unanswered", { count: data.unanswered }), active: unanswered },
    { key: "all", label: t("all"), active: !unanswered },
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <nav className="flex gap-1 border-b" aria-label={t("title")}>
        {tabs.map((x) => (
          <Link
            key={x.key}
            href={{ pathname: "/seller/reviews", query: x.key === "all" ? { show: "all" } : {} }}
            aria-current={x.active ? "page" : undefined}
            className={cn("border-b-2 px-3 py-2 text-sm", x.active ? "border-cta font-semibold" : "border-transparent text-muted-foreground")}
          >
            {x.label}
          </Link>
        ))}
      </nav>
      <Panel>
        {data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="divide-y">
            {data.items.map((r) => (
              <li key={r.id} className="space-y-1 py-3 text-sm first:pt-0" data-testid="seller-review">
                <Link href={`/p/${r.productSlug}`} className="font-semibold hover:underline">
                  {r.productTitle}
                </Link>
                <div className="flex flex-wrap items-center gap-2">
                  <Stars value={r.rating} label={tr("outOf", { avg: r.rating })} />
                  <span>{r.author}</span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(r.createdAt, locale, false)}</span>
                </div>
                {r.body && <p className="whitespace-pre-line">{r.body}</p>}
                {r.sellerReply ? (
                  <div className="rounded-md bg-page p-2">
                    <p className="text-xs font-medium">{t("yourReply")}</p>
                    <p className="whitespace-pre-line">{r.sellerReply}</p>
                  </div>
                ) : (
                  <ReplyForm id={r.id} />
                )}
              </li>
            ))}
          </ul>
        )}
        {data.pageCount > 1 && (
          <nav className="mt-4 flex justify-between text-sm" aria-label={tr("pageOf", { page, count: data.pageCount })}>
            {page > 1 ? <Link href={{ pathname: "/seller/reviews", query: { ...(unanswered ? {} : { show: "all" }), page: page - 1 } }}>← {tr("prev")}</Link> : <span />}
            <span>{tr("pageOf", { page, count: data.pageCount })}</span>
            {page < data.pageCount ? <Link href={{ pathname: "/seller/reviews", query: { ...(unanswered ? {} : { show: "all" }), page: page + 1 } }}>{tr("next")} →</Link> : <span />}
          </nav>
        )}
      </Panel>
    </div>
  );
}
