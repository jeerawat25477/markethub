import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { SellerMetaDto, SellerProductDetail } from "@repo/contracts";
import { NoAccess } from "@/components/seller/no-access";
import { ProductEditor } from "@/components/seller/product-editor";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: PageProps<"/[locale]/seller/products/[id]">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Seller" });
  return { title: t("editProduct"), robots: { index: false } };
}

export default async function EditProductPage({ params }: PageProps<"/[locale]/seller/products/[id]">) {
  const { id } = await params;
  await requireMe(`/seller/products/${id}`);
  if (!UUID.test(id)) notFound();
  const [product, meta] = await Promise.all([
    sellerGet<SellerProductDetail>(`/api/seller/products/${id}`),
    sellerGet<SellerMetaDto>("/api/seller/meta"),
  ]);
  if (!product || !meta) return <NoAccess kind="seller" />;
  return <ProductEditor initial={product} meta={meta} />;
}
