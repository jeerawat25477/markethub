import { getLocale, getTranslations } from "next-intl/server";
import type { SellerReturnDto } from "@repo/contracts";
import { ReturnActions } from "@/components/seller/after-sales";
import { StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";

const pill = (s: SellerReturnDto["status"]) => (s === "refunded" ? "completed" : s === "rejected" || s === "cancelled" ? "rejected" : "pending");

/** One return for the store: what, why, where the parcel is, and the next step. */
export async function ReturnView({ ret, link = true }: { ret: SellerReturnDto; link?: boolean }) {
  const t = await getTranslations("SellerReturns");
  const ta = await getTranslations("AfterSales");
  const ts = await getTranslations("Shipment");
  const locale = await getLocale();
  return (
    <article className="space-y-2 text-sm" data-testid="seller-return" data-status={ret.status}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {link ? (
            <Link href={`/seller/returns/${ret.id}`} className="font-semibold hover:underline">
              {t("order", { number: ret.orderNumber })}
            </Link>
          ) : (
            <span className="font-semibold">{t("order", { number: ret.orderNumber })}</span>
          )}
          <p className="text-xs text-muted-foreground">
            {t("buyer", { name: ret.buyerName })} · {formatDateTime(ret.createdAt, locale)}
          </p>
        </div>
        <StatusPill status={pill(ret.status)} label={ta(`returnStatus.${ret.status}`)} />
      </div>
      <ul className="text-muted-foreground">
        {ret.items.map((i) => (
          <li key={i.orderItemId}>
            {i.title} ({i.sku}) × {i.quantity} · {money(i.amount, locale)}
          </li>
        ))}
      </ul>
      <p>
        <span className="font-medium">{ta(`reasons.${ret.reason}`)}</span>
        {ret.note ? ` — ${ret.note}` : ""}
      </p>
      <p>{ta("refundAmount", { amount: money(ret.refund, locale) })}</p>
      {ret.rejectReason && <p className="text-deal">{ta("rejectReason", { reason: ret.rejectReason })}</p>}
      {ret.returnCarrier && ret.returnTracking && (
        <p className="text-muted-foreground">{ta("trackingLabel", { carrier: ts(`carrier.${ret.returnCarrier}`), tracking: ret.returnTracking })}</p>
      )}
      {ret.restocked !== null && <p className="text-muted-foreground">{t("restocked", { yes: String(ret.restocked) })}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <ReturnActions ret={ret} />
        <Link href={`/seller/orders/${ret.sellerOrderId}`} className="text-xs underline underline-offset-4 hover:no-underline">
          {t("viewOrder")}
        </Link>
      </div>
    </article>
  );
}
