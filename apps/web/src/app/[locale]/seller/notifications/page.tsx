import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { NotificationList } from "@repo/contracts";
import { NoAccess } from "@/components/seller/no-access";
import { NotificationsView } from "@/components/seller/notifications-view";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/seller/notifications">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Notifications" });
  return { title: t("title"), robots: { index: false } };
}

export default async function SellerNotificationsPage({ searchParams }: PageProps<"/[locale]/seller/notifications">) {
  await requireMe("/seller/notifications");
  // The seller check (403 → NoAccess) comes from the overview; notices themselves are per user
  if (!(await sellerGet("/api/seller/meta"))) return <NoAccess kind="seller" />;
  const page = pageParam((await searchParams).page);
  const data = await sellerGet<NotificationList>(`/api/notifications?page=${page}`);
  if (!data) return <NoAccess kind="seller" />;
  return <NotificationsView data={data} />;
}
