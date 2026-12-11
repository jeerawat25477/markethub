import { getLocale, getTranslations } from "next-intl/server";
import type { AdminBanner, AdminBannerList } from "@repo/contracts";
import { AdminAction } from "@/components/admin/admin-action";
import { type AdminField, AdminForm } from "@/components/admin/admin-form";
import { Empty, PageTitle } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { StatusPill } from "@/components/seller/ui";
import { adminMetadata } from "@/lib/admin-meta";
import { formatDateTime } from "@/lib/orders";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/banners">) => adminMetadata(params, "navBanners");

export default async function AdminBannersPage() {
  await requireMe("/admin/banners");
  const list = await sellerGet<AdminBannerList>("/api/admin/banners");
  if (!list) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();
  const fields = (b?: AdminBanner): AdminField[] => [
    { name: "image", label: t("banner.image"), type: "image", required: !b, hint: t(b ? "banner.imageKeep" : "banner.imageHint") },
    { name: "titleTh", label: t("banner.titleTh"), type: "text", required: true, maxLength: 80, defaultValue: b?.titleTh },
    { name: "titleEn", label: t("banner.titleEn"), type: "text", required: true, maxLength: 80, defaultValue: b?.titleEn },
    { name: "subtitleTh", label: t("banner.subtitleTh"), type: "text", maxLength: 160, nullable: true, defaultValue: b?.subtitleTh },
    { name: "subtitleEn", label: t("banner.subtitleEn"), type: "text", maxLength: 160, nullable: true, defaultValue: b?.subtitleEn },
    { name: "href", label: t("banner.href"), type: "text", required: true, maxLength: 300, defaultValue: b?.href ?? "/", hint: t("banner.hrefHint") },
    { name: "sortOrder", label: t("sortOrder"), type: "number", min: 0, max: 9999, defaultValue: b?.sortOrder ?? 0 },
    { name: "startsAt", label: t("startsAt"), type: "datetime", defaultValue: b?.startsAt, hint: b ? undefined : t("banner.startsNow") },
    { name: "endsAt", label: t("endsAt"), type: "datetime", nullable: true, defaultValue: b?.endsAt, hint: t("banner.noEnd") },
    { name: "isActive", label: t("banner.active"), type: "checkbox", defaultValue: b?.isActive ?? true },
  ];

  return (
    <>
      <PageTitle action={<AdminForm path="/api/admin/banners" label={t("add")} title={t("banner.addTitle")} submit={t("save")} done={t("saved")} fields={fields()} testId="banner-add" variant="primary" />}>
        {t("navBanners")}
      </PageTitle>
      <p className="text-sm text-muted-foreground">{t("cacheNote")}</p>
      {list.items.length === 0 ? (
        <Empty>{t("empty")}</Empty>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.items.map((b) => (
            <li key={b.id} className="overflow-hidden rounded-lg border bg-surface text-sm" data-testid="admin-banner" data-live={b.live}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={b.image} alt="" className="aspect-[3/1] w-full bg-muted object-cover" />
              <div className="space-y-1 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{locale === "th" ? b.titleTh : b.titleEn}</p>
                  <StatusPill status={b.live ? "active" : b.isActive ? "pending" : "archived"} label={t(b.live ? "banner.live" : b.isActive ? "banner.notNow" : "banner.off")} />
                </div>
                <p className="text-muted-foreground">{b.href}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(b.startsAt, locale)} – {b.endsAt ? formatDateTime(b.endsAt, locale) : t("banner.noEndShort")} · {t("sortOrder")} {b.sortOrder}
                </p>
                <div className="flex justify-end gap-2 pt-1">
                  <AdminForm path={`/api/admin/banners/${b.id}`} method="PATCH" label={t("edit")} title={t("banner.editTitle")} submit={t("save")} done={t("saved")} fields={fields(b)} testId="banner-edit" />
                  <AdminAction
                    path={`/api/admin/banners/${b.id}`}
                    method="DELETE"
                    label={t("delete")}
                    done={t("deleted")}
                    testId="banner-delete"
                    dialog={{ title: t("deleteTitle", { name: b.titleTh }), body: t("deleteBody"), confirm: t("delete") }}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
