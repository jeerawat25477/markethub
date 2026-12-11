import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { SellerOrderDetail } from "@repo/contracts";
import { ProductImage } from "@/components/catalog/product-image";
import { ShipmentInfo } from "@/components/orders/shipment-info";
import { NoAccess } from "@/components/seller/no-access";
import { OrderActions, PrintButton } from "@/components/seller/order-actions";
import { SellerCancel } from "@/components/seller/after-sales";
import { Panel, StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { formatArea } from "@/lib/address";
import { optionsLabel } from "@/lib/cart";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/seller/orders/[id]">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "SellerOrders" });
  return { title: t("title"), robots: { index: false } };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function SellerOrderPage({ params }: PageProps<"/[locale]/seller/orders/[id]">) {
  const { id } = await params;
  await requireMe(`/seller/orders/${id}`);
  const t = await getTranslations("SellerOrders");
  if (!UUID.test(id)) notFound();
  const order = await sellerGet<SellerOrderDetail>(`/api/seller/orders/${id}`);
  if (!order) return <NoAccess kind="seller" />;
  const locale = await getLocale();
  const tc = await getTranslations("Checkout");

  return (
    <div className="space-y-4">
      <Link href="/seller/orders" className="text-sm underline underline-offset-4 hover:no-underline print:hidden">
        ← {t("back")}
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold" data-testid="seller-order-number">
            {order.orderNumber}
          </h1>
          <p className="text-sm text-muted-foreground">{t("paidAt", { date: formatDateTime(order.paidAt, locale) })}</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill
            status={
              order.fulfillmentStatus === "delivered"
                ? "completed"
                : order.fulfillmentStatus === "cancelled"
                  ? "rejected"
                  : order.fulfillmentStatus === "unfulfilled"
                    ? "pending"
                    : "processing"
            }
            label={t(`fulfillment.${order.fulfillmentStatus}`)}
          />
          <PrintButton />
        </div>
      </header>

      <OrderActions id={order.id} status={order.fulfillmentStatus} />
      {order.canCancel && (
        <div className="print:hidden">
          <SellerCancel id={order.id} />
        </div>
      )}
      {order.cancellation && (
        <p className="rounded-lg border border-deal/40 bg-surface p-3 text-sm text-deal" data-testid="seller-order-cancelled">
          {t("cancelledBy", { by: order.cancellation.by, date: formatDateTime(order.cancellation.at, locale), reason: order.cancellation.reason })}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Panel title={t("shipTo")}>
          <p className="text-sm font-semibold">
            {order.address.recipientName} · {order.address.phone}
          </p>
          <p className="text-sm">
            {order.address.line1}
            {order.address.line2 ? ` ${order.address.line2}` : ""} {formatArea(order.address.area, locale)}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("method", { name: locale === "en" ? order.shipping.name.en : order.shipping.name.th })}
          </p>
        </Panel>
        <Panel title={t("shipment")}>
          {order.shipment ? (
            <ShipmentInfo shipment={order.shipment} packedAt={order.packedAt} />
          ) : (
            <p className="text-sm text-muted-foreground">
              {order.packedAt ? t("packedOn", { date: formatDateTime(order.packedAt, locale) }) : t("notShipped")}
            </p>
          )}
        </Panel>
      </div>

      <Panel title={t("items")}>
        <ul className="divide-y" data-testid="packing-list">
          {order.items.map((i) => (
            <li key={i.id} className="flex gap-3 py-3 text-sm">
              <div className="relative size-14 shrink-0 overflow-hidden rounded-md bg-muted print:hidden">
                {i.image && <ProductImage src={i.image.url} alt={i.image.alt} fill sizes="56px" className="object-contain" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{i.title}</p>
                {i.options.length > 0 && <p className="text-muted-foreground">{optionsLabel(i.options, locale)}</p>}
                <p className="text-xs text-muted-foreground">{t("sku", { sku: i.sku })}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-semibold">× {i.quantity}</p>
                <p className="text-xs text-muted-foreground">{money(i.lineTotal, locale)}</p>
              </div>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1 border-t pt-3 text-sm sm:ml-auto sm:w-72">
          <Row label={tc("subtotal")} value={money(order.totals.subtotal, locale)} />
          {order.totals.discount.amount - order.totals.coupon.amount > 0 && (
            <Row label={tc("discount")} value={`−${money({ amount: order.totals.discount.amount - order.totals.coupon.amount, currency: "THB" }, locale)}`} />
          )}
          {order.couponCode && <Row label={t("coupon", { code: order.couponCode })} value={`−${money(order.totals.coupon, locale)}`} />}
          <Row label={tc("shipping")} value={order.totals.shipping.amount === 0 ? tc("free") : money(order.totals.shipping, locale)} />
          <Row label={tc("total")} value={money(order.totals.total, locale)} strong />
          <div className="print:hidden">
            <Row label={t("commissionRow")} value={`−${money(order.commission, locale)}`} />
            {order.refunded.amount > 0 && <Row label={t("refundedRow")} value={`−${money(order.refunded, locale)}`} />}
          </div>
        </dl>
      </Panel>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? "flex justify-between border-t pt-1 font-semibold" : "flex justify-between"}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
