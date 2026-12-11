import { getTranslations } from "next-intl/server";
import type { AdminBrand, AdminBrandList } from "@repo/contracts";
import { AdminAction } from "@/components/admin/admin-action";
import { type AdminField, AdminForm } from "@/components/admin/admin-form";
import { Empty, PageTitle, Pager, SearchForm, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { qs, str } from "@/lib/admin";
import { adminMetadata } from "@/lib/admin-meta";
import { pageParam, sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/brands">) => adminMetadata(params, "navBrands");

export default async function AdminBrandsPage({ searchParams }: PageProps<"/[locale]/admin/brands">) {
  await requireMe("/admin/brands");
  const sp = await searchParams;
  const q = str(sp.q);
  const list = await sellerGet<AdminBrandList>(`/api/admin/brands?${qs({ q, page: pageParam(sp.page) })}`);
  if (!list) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const fields = (b?: AdminBrand): AdminField[] => [
    ...(b ? [] : [{ name: "slug", label: t("cat.slug"), type: "text", required: true, maxLength: 60, pattern: "[a-z0-9](?:[a-z0-9\\-]{0,58}[a-z0-9])?", hint: t("slugHint") } as AdminField]),
    { name: "name", label: t("name"), type: "text", required: true, maxLength: 80, defaultValue: b?.name },
  ];

  return (
    <>
      <PageTitle action={<AdminForm path="/api/admin/brands" label={t("add")} title={t("brand.addTitle")} submit={t("save")} done={t("saved")} fields={fields()} testId="brand-add" variant="primary" />}>
        {t("navBrands")}
      </PageTitle>
      <SearchForm defaultValue={q} placeholder={t("brand.search")} />
      {list.items.length === 0 ? (
        <Empty>{t("empty")}</Empty>
      ) : (
        <div className={tableWrap}>
          <table className={tableClass}>
            <thead>
              <tr>
                <th>{t("name")}</th>
                <th>{t("cat.slug")}</th>
                <th>{t("productCount")}</th>
                <th>
                  <span className="sr-only">{t("actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((b) => (
                <tr key={b.id} data-testid="admin-brand" data-slug={b.slug}>
                  <td className="font-medium">{b.name}</td>
                  <td className="font-mono text-xs">{b.slug}</td>
                  <td>{b.productCount}</td>
                  <td>
                    <div className="flex justify-end gap-2">
                      <AdminForm path={`/api/admin/brands/${b.id}`} method="PATCH" label={t("edit")} title={t("brand.editTitle", { name: b.name })} submit={t("save")} done={t("saved")} fields={fields(b)} testId="brand-edit" />
                      {b.productCount === 0 ? (
                        <AdminAction
                          path={`/api/admin/brands/${b.id}`}
                          method="DELETE"
                          label={t("delete")}
                          done={t("deleted")}
                          testId="brand-delete"
                          dialog={{ title: t("deleteTitle", { name: b.name }), body: t("deleteBody"), confirm: t("delete") }}
                        />
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager pathname="/admin/brands" keep={{ q }} page={list.page} pageCount={list.pageCount} total={list.total} />
    </>
  );
}
