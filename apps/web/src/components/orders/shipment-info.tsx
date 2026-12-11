import { ExternalLink, Package, PackageCheck, Truck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ShipmentDto } from "@repo/contracts";
import { formatDateTime } from "@/lib/orders";

/** Carrier, tracking number (with the carrier's tracking page) and the steps so far. */
export function ShipmentInfo({ shipment, packedAt }: { shipment: ShipmentDto; packedAt: string | null }) {
  const t = useTranslations("Shipment");
  const locale = useLocale();
  const steps = [
    packedAt && { icon: Package, label: t("packed"), at: packedAt },
    { icon: Truck, label: t("shipped"), at: shipment.shippedAt },
    shipment.deliveredAt && {
      icon: PackageCheck,
      label: shipment.deliveredBy === "auto" ? t("deliveredAuto") : t("delivered"),
      at: shipment.deliveredAt,
    },
  ].filter(Boolean) as { icon: typeof Truck; label: string; at: string }[];

  return (
    <div className="space-y-2 text-sm" data-testid="shipment">
      <p>
        {t(`carrier.${shipment.carrier}`)} · <span className="font-mono font-semibold" data-testid="tracking-number">{shipment.trackingNumber}</span>
      </p>
      {shipment.trackingUrl && (
        <a
          href={shipment.trackingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium underline underline-offset-4 hover:no-underline print:hidden"
        >
          {t("track")} <ExternalLink className="size-3.5" aria-hidden />
          <span className="sr-only">{t("newTab")}</span>
        </a>
      )}
      <ol className="space-y-1">
        {steps.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-muted-foreground">
            <s.icon className="size-4 shrink-0" aria-hidden />
            <span>
              {s.label} · {formatDateTime(s.at, locale)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
