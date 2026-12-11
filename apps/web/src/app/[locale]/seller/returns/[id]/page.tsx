import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { SellerReturnDto } from "@repo/contracts";
import { NoAccess } from "@/components/seller/no-access";
import { ReturnView } from "@/components/seller/return-view";
import { Panel } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/seller/returns/[id]">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "SellerReturns" });
  return { title: t("title"), robots: { index: false } };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function SellerReturnPage({ params }: PageProps<"/[locale]/seller/returns/[id]">) {
  const { id } = await params;
  await requireMe(`/seller/returns/${id}`);
  if (!UUID.test(id)) notFound();
  const ret = await sellerGet<SellerReturnDto>(`/api/seller/returns/${id}`);
  if (!ret) return <NoAccess kind="seller" />;
  const t = await getTranslations("SellerReturns");
  return (
    <div className="space-y-4">
      <Link href="/seller/returns" className="text-sm underline underline-offset-4 hover:no-underline">
        ← {t("title")}
      </Link>
      <Panel>
        <ReturnView ret={ret} link={false} />
      </Panel>
    </div>
  );
}
