import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { SellerCouponList } from "@repo/contracts";
import { CouponManager } from "@/components/seller/coupon-manager";
import { NoAccess } from "@/components/seller/no-access";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/seller/coupons">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "SellerCoupons" });
  return { title: t("title"), robots: { index: false } };
}

export default async function SellerCouponsPage() {
  await requireMe("/seller/coupons");
  const data = await sellerGet<SellerCouponList>("/api/seller/coupons");
  if (!data) return <NoAccess kind="seller" />;
  return <CouponManager coupons={data.items} />;
}
