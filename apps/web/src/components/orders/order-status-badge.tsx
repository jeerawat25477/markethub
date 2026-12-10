import { useTranslations } from "next-intl";
import type { OrderStatus } from "@repo/contracts";
import { STATUS_CLASS } from "@/lib/orders";
import { cn } from "@/lib/utils";

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const t = useTranslations("Orders.status");
  return (
    <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS_CLASS[status])} data-testid="order-status" data-status={status}>
      {t(status)}
    </span>
  );
}
