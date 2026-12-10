import { Package } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/** Header entry to order history (signed-out visitors are sent to sign in by the page). */
export function OrdersLink() {
  const t = useTranslations("Header");
  return (
    <Link
      href="/account/orders"
      data-testid="orders-link"
      className="hidden items-end gap-1 rounded-sm px-1 py-1 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta md:flex"
    >
      <Package className="size-6" aria-hidden />
      {t("orders")}
    </Link>
  );
}
