import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReviewableItem, ReviewableList } from "@repo/contracts";
import { ProductImage } from "@/components/catalog/product-image";
import { ReviewButton } from "@/components/orders/after-sales";
import { Stars } from "@/components/reviews/stars";
import { Link } from "@/i18n/navigation";
import { apiGet } from "@/lib/api";
import { optionsLabel } from "@/lib/cart";
import { formatDateTime } from "@/lib/orders";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/account/reviews">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "AfterSales" });
  return { title: t("myReviews"), robots: { index: false } };
}

export default async function ReviewsPage() {
  await requireMe("/account/reviews");
  const t = await getTranslations("AfterSales");
  const locale = await getLocale();
  const list = (await apiGet<ReviewableList>("/api/account/reviews", { auth: true }))!;
  const todo = list.items.filter((i) => !i.review);
  const done = list.items.filter((i) => i.review);

  const Item = ({ i }: { i: ReviewableItem }) => (
    <li className="flex gap-3 rounded-lg border bg-surface p-3 text-sm" data-testid="reviewable">
      <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-muted">
        {i.image && <ProductImage src={i.image.url} alt={i.image.alt} fill sizes="64px" className="object-contain" />}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <Link href={`/p/${i.productSlug}`} className="line-clamp-2 font-medium hover:underline">
          {i.title}
        </Link>
        {i.options.length > 0 && <p className="text-muted-foreground">{optionsLabel(i.options, locale)}</p>}
        <p className="text-xs text-muted-foreground">{t("deliveredOn", { date: formatDateTime(i.deliveredAt, locale, false) })}</p>
        {i.review && (
          <>
            <Stars value={i.review.rating} label={t("stars", { count: i.review.rating })} />
            {i.review.body && <p className="whitespace-pre-line">{i.review.body}</p>}
            {i.review.sellerReply && (
              <p className="rounded-md bg-page p-2 text-xs">
                <span className="font-medium">{t("storeReply")}: </span>
                {i.review.sellerReply}
              </p>
            )}
          </>
        )}
      </div>
      <div className="shrink-0">
        <ReviewButton orderItemId={i.orderItemId} title={i.title} existing={i.review} />
      </div>
    </li>
  );

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("myReviews")}</h1>
      {list.items.length === 0 && <p className="rounded-lg border border-dashed bg-surface px-4 py-10 text-center text-sm">{t("nothingToReview")}</p>}
      {todo.length > 0 && (
        <section className="space-y-2" aria-labelledby="to-review">
          <h2 id="to-review" className="text-lg font-semibold">
            {t("toReview")} ({todo.length})
          </h2>
          <ul className="space-y-2">
            {todo.map((i) => (
              <Item key={i.orderItemId} i={i} />
            ))}
          </ul>
        </section>
      )}
      {done.length > 0 && (
        <section className="space-y-2" aria-labelledby="reviewed">
          <h2 id="reviewed" className="text-lg font-semibold">
            {t("reviewed")} ({done.length})
          </h2>
          <ul className="space-y-2">
            {done.map((i) => (
              <Item key={i.orderItemId} i={i} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
