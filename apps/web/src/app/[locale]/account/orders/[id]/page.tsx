import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { OrderDetailDto } from "@repo/contracts";
import { ProductImage } from "@/components/catalog/product-image";
import { OrderRefresher } from "@/components/orders/order-refresher";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { ConfirmReceipt } from "@/components/orders/confirm-receipt";
import { ShipmentInfo } from "@/components/orders/shipment-info";
import { CancelPart, ReturnCard, ReturnRequest, ReviewButton } from "@/components/orders/after-sales";
import { Link } from "@/i18n/navigation";
import { formatArea } from "@/lib/address";
import { ApiError, apiGet } from "@/lib/api";
import { optionsLabel } from "@/lib/cart";
import { money } from "@/lib/catalog";
import { formatDateTime, formatTime } from "@/lib/orders";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/account/orders/[id]">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Orders" });
  return { title: t("title"), robots: { index: false } };
}

async function load(id: string) {
  try {
    return await apiGet<OrderDetailDto>(`/api/orders/${encodeURIComponent(id)}`, { auth: true, allow404: true });
  } catch (err) {
    if (err instanceof ApiError && err.status === 422) return null; // not a uuid
    throw err;
  }
}

export default async function OrderPage({ params, searchParams }: PageProps<"/[locale]/account/orders/[id]">) {
  const { id } = await params;
  await requireMe(`/account/orders/${id}`);
  const order = await load(id);
  if (!order) notFound();
  const t = await getTranslations("Orders");
  const ta = await getTranslations("AfterSales");
  const locale = await getLocale();
  const justPlaced = (await searchParams).placed === "1";
  // Keep refreshing until the order itself says paid: order and payment are read separately,
  // so a render can land between the two (payment succeeded, order not yet paid).
  const waiting = justPlaced && order.status === "pending_payment" && order.payment?.status !== "failed";

  return (
    <div className="space-y-4">
      <OrderRefresher active={waiting} paid={justPlaced && order.status === "paid"} />
      <Link href="/account/orders" className="text-sm underline underline-offset-4 hover:no-underline">
        ← {t("backToOrders")}
      </Link>

      {justPlaced && order.status === "paid" && (
        <div className="rounded-lg border border-success/40 bg-success/10 p-4" role="status" data-testid="order-thanks">
          <p className="font-semibold">{t("thanksTitle")}</p>
          <p className="text-sm">{t("thanksBody")}</p>
        </div>
      )}
      {waiting && (
        <p className="rounded-lg border bg-surface p-4 text-sm" role="status" data-testid="order-confirming">
          {t("confirming")}
        </p>
      )}

      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold" data-testid="order-number">
            {t("number", { number: order.number })}
          </h1>
          <p className="text-sm text-muted-foreground">{t("placedOn", { date: formatDateTime(order.createdAt, locale) })}</p>
        </div>
        <OrderStatusBadge status={order.status} />
      </header>

      {order.cancelReason && (
        <p className="rounded-lg border border-deal/40 bg-surface p-3 text-sm text-deal" data-testid="cancel-reason">
          {t(`cancelReason.${order.cancelReason}`)}
        </p>
      )}
      {order.payment?.payUrl && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-surface p-4">
          <p className="text-sm">{t("payBy", { time: formatTime(order.paymentExpiresAt, locale) })}</p>
          <a href={order.payment.payUrl} className="rounded-full bg-cta px-4 py-2 text-sm font-semibold text-cta-foreground hover:bg-cta-hover" data-testid="pay-now">
            {t("payNow")}
          </a>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-lg border bg-surface p-4 text-sm" aria-labelledby="order-address">
          <h2 id="order-address" className="mb-1 font-semibold">
            {t("address")}
          </h2>
          <p>
            {order.address.recipientName} · {order.address.phone}
          </p>
          <p>
            {order.address.line1}
            {order.address.line2 ? ` ${order.address.line2}` : ""} {formatArea(order.address.area, locale)}
          </p>
        </section>
        <section className="rounded-lg border bg-surface p-4 text-sm" aria-labelledby="order-payment">
          <h2 id="order-payment" className="mb-1 font-semibold">
            {t("paymentTitle")}
          </h2>
          {order.payment && (
            <p data-testid="payment-status">
              {t(`payment.${order.payment.status}`)} · {t("paymentMock")}
            </p>
          )}
          {order.payment?.refunded && <p className="text-deal">{t("refunded", { amount: money(order.payment.refunded, locale) })}</p>}
          <dl className="mt-2 space-y-1">
            <Row label={t("total")} value={money(order.totals.total, locale)} strong testId="order-total" />
          </dl>
        </section>
      </div>

      {order.sellerOrders.map((s) => (
        <section key={s.id} className="rounded-lg border bg-surface" aria-labelledby={`so-${s.id}`} data-testid="seller-order">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
            <h2 id={`so-${s.id}`} className="font-semibold">
              {s.storeName}
            </h2>
            <span className="text-xs text-muted-foreground">
              {t(`fulfillment.${s.fulfillmentStatus}`)} ·{" "}
              {t("shippingBy", { method: locale === "en" ? s.shipping.name.en : s.shipping.name.th, min: s.shipping.etaDaysMin, max: s.shipping.etaDaysMax })}
            </span>
          </div>
          <ul className="divide-y px-4">
            {s.items.map((i) => (
              <li key={i.id} className="flex gap-3 py-3 text-sm" data-testid="order-item">
                <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-muted">
                  {i.image && <ProductImage src={i.image.url} alt={i.image.alt} fill sizes="64px" className="object-contain" />}
                </div>
                <div className="min-w-0 flex-1">
                  <Link href={`/p/${i.productSlug}`} className="line-clamp-2 font-medium hover:underline">
                    {i.title}
                  </Link>
                  {i.options.length > 0 && <p className="text-muted-foreground">{optionsLabel(i.options, locale)}</p>}
                  <p className="text-xs text-muted-foreground">{t("sku", { sku: i.sku })}</p>
                  {s.lines[i.id]?.canReview && (
                    <div className="mt-1">
                      <ReviewButton orderItemId={i.id} title={i.title} />
                    </div>
                  )}
                  {s.lines[i.id]?.reviewId && (
                    <Link href="/account/reviews" className="mt-1 inline-block text-xs underline underline-offset-4 hover:no-underline" data-testid="reviewed-link">
                      {ta("reviewed")}
                    </Link>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-semibold">{money(i.lineTotal, locale)}</p>
                  <p className="text-xs text-muted-foreground">
                    {money(i.unitPrice, locale)} × {i.quantity}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          {(s.shipment || s.couponCode) && (
            <div className="flex flex-wrap items-end justify-between gap-3 border-t px-4 py-3">
              {s.shipment ? <ShipmentInfo shipment={s.shipment} packedAt={s.packedAt} /> : <span />}
              {s.couponCode && (
                <p className="text-sm text-deal" data-testid="order-coupon">
                  {t("couponUsed", { code: s.couponCode, amount: money(s.totals.coupon, locale) })}
                </p>
              )}
            </div>
          )}
          {s.cancellation && (
            <p className="border-t px-4 py-3 text-sm text-deal" data-testid="part-cancelled">
              {ta("cancelledBy", { by: s.cancellation.by, date: formatDateTime(s.cancellation.at, locale), reason: s.cancellation.reason })}
            </p>
          )}
          {s.refunded.amount > 0 && (
            <p className="border-t px-4 py-2 text-sm" data-testid="part-refunded">
              {ta("refunded", { amount: money(s.refunded, locale) })}
            </p>
          )}
          {s.canCancel && (
            <div className="border-t px-4 py-3">
              <CancelPart orderId={order.id} sellerOrderId={s.id} storeName={s.storeName} amount={s.totals.total.amount} />
            </div>
          )}
          {s.returns.length > 0 && (
            <div className="space-y-2 border-t px-4 py-3">
              {s.returns.map((ret) => (
                <ReturnCard key={ret.id} ret={ret} />
              ))}
            </div>
          )}
          {s.canReturn && s.returnWindowEndsAt && (
            <div className="border-t px-4 py-3">
              <ReturnRequest
                orderId={order.id}
                sellerOrderId={s.id}
                until={s.returnWindowEndsAt}
                lines={s.items.map((i) => ({ id: i.id, title: i.title, returnable: s.lines[i.id]?.returnable ?? 0 }))}
              />
            </div>
          )}
          {s.canConfirmReceipt && (
            <div className="border-t px-4 py-3">
              <ConfirmReceipt orderId={order.id} sellerOrderId={s.id} storeName={s.storeName} />
            </div>
          )}
        </section>
      ))}

      <section className="rounded-lg border bg-surface p-4 text-sm md:ml-auto md:w-80" aria-label={t("total")}>
        <OrderTotals order={order} locale={locale} />
      </section>
    </div>
  );
}

async function OrderTotals({ order, locale }: { order: OrderDetailDto; locale: string }) {
  const t = await getTranslations("Checkout");
  return (
    <dl className="space-y-1">
      <Row label={t("subtotal")} value={money(order.totals.subtotal, locale)} />
      {order.totals.discount.amount - order.totals.coupon.amount > 0 && (
        <Row label={t("discount")} value={`−${money({ amount: order.totals.discount.amount - order.totals.coupon.amount, currency: "THB" }, locale)}`} />
      )}
      {order.totals.coupon.amount > 0 && <Row label={t("coupon")} value={`−${money(order.totals.coupon, locale)}`} />}
      <Row label={t("shipping")} value={order.totals.shipping.amount === 0 ? t("free") : money(order.totals.shipping, locale)} />
      <Row label={t("total")} value={money(order.totals.total, locale)} strong />
      <p className="text-xs text-muted-foreground">{t("vatIncluded", { amount: money(order.totals.vat, locale) })}</p>
    </dl>
  );
}

function Row({ label, value, strong, testId }: { label: string; value: string; strong?: boolean; testId?: string }) {
  return (
    <div className={strong ? "flex justify-between border-t pt-1 font-semibold" : "flex justify-between"}>
      <dt>{label}</dt>
      <dd data-testid={testId}>{value}</dd>
    </div>
  );
}
