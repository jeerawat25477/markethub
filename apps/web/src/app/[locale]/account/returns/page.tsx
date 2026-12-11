import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { MyReturnList } from "@repo/contracts";
import { ReturnCard } from "@/components/orders/after-sales";
import { Link } from "@/i18n/navigation";
import { apiGet } from "@/lib/api";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/account/returns">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "AfterSales" });
  return { title: t("myReturns"), robots: { index: false } };
}

export default async function ReturnsPage() {
  await requireMe("/account/returns");
  const t = await getTranslations("AfterSales");
  const list = (await apiGet<MyReturnList>("/api/returns", { auth: true }))!;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("myReturns")}</h1>
      {list.items.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-surface px-4 py-10 text-center text-sm" data-testid="returns-empty">
          {t("myReturnsEmpty")}
        </p>
      ) : (
        <ul className="space-y-3">
          {list.items.map((r) => (
            <li key={r.id} className="space-y-2 rounded-lg border bg-surface p-3">
              <Link href={`/account/orders/${r.orderId}`} className="text-sm font-medium underline underline-offset-4 hover:no-underline">
                {t("orderLink", { number: r.orderNumber, store: r.storeName })}
              </Link>
              <ReturnCard ret={r} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
