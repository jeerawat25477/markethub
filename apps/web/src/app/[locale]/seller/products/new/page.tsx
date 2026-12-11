import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { SellerMetaDto } from "@repo/contracts";
import { NoAccess } from "@/components/seller/no-access";
import { ProductBasicsForm } from "@/components/seller/product-basics-form";
import { Panel } from "@/components/seller/ui";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/seller/products/new">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Seller" });
  return { title: t("addProduct"), robots: { index: false } };
}

export default async function NewProductPage() {
  await requireMe("/seller/products/new");
  const t = await getTranslations("Seller");
  const meta = await sellerGet<SellerMetaDto>("/api/seller/meta");
  if (!meta) return <NoAccess kind="seller" />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("addProduct")}</h1>
      <p className="text-sm text-muted-foreground">{t("newProductLead")}</p>
      <Panel>
        <ProductBasicsForm meta={meta} />
      </Panel>
    </div>
  );
}
