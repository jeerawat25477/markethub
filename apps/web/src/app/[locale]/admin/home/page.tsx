import { getLocale, getTranslations } from "next-intl/server";
import type { AdminHome } from "@repo/contracts";
import { AdminAction } from "@/components/admin/admin-action";
import { HomeSectionsEditor } from "@/components/admin/home-sections";
import { Empty, PageTitle } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Panel } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { adminMetadata } from "@/lib/admin-meta";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/home">) => adminMetadata(params, "navHome");

export default async function AdminHomePage() {
  await requireMe("/admin/home");
  const home = await sellerGet<AdminHome>("/api/admin/home");
  if (!home) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();

  return (
    <>
      <PageTitle>{t("navHome")}</PageTitle>
      <p className="text-sm text-muted-foreground">{t("cacheNote")}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={t("home.sections")}>
          <HomeSectionsEditor initial={home.sections} />
        </Panel>
        <div className="space-y-4">
          <Panel title={t("home.popular")} action={<Link href="/admin/categories" className="text-sm underline underline-offset-4">{t("home.manageCategories")}</Link>}>
            {home.popularCategories.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("home.popularNone")}</p>
            ) : (
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                {home.popularCategories.map((c) => (
                  <li key={c.id}>{locale === "th" ? c.nameTh : c.nameEn}</li>
                ))}
              </ol>
            )}
          </Panel>
          <Panel title={t("home.featured")} action={<Link href="/admin/products?status=active" className="text-sm underline underline-offset-4">{t("home.pickFeatured")}</Link>}>
            {home.featured.length === 0 ? (
              <Empty>{t("home.featuredNone")}</Empty>
            ) : (
              <ul className="divide-y text-sm">
                {home.featured.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-2" data-testid="featured-product">
                    {p.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image} alt="" className="size-10 rounded object-cover" />
                    ) : (
                      <span className="size-10 rounded bg-muted" />
                    )}
                    <span className="min-w-0 flex-1">
                      <Link href={`/admin/products/${p.id}`} className="font-medium hover:underline">
                        {p.title}
                      </Link>
                      <span className="block text-xs text-muted-foreground">{p.store}</span>
                    </span>
                    <AdminAction path={`/api/admin/products/${p.id}/featured`} method="PUT" body={{ featured: false }} label={t("home.unfeature")} done={t("saved")} testId="unfeature" />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
