import { getLocale, getTranslations } from "next-intl/server";
import type { AdminCategory, AdminCategoryList } from "@repo/contracts";
import { AdminAction } from "@/components/admin/admin-action";
import { type AdminField, AdminForm } from "@/components/admin/admin-form";
import { Empty, PageTitle, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Link } from "@/i18n/navigation";
import { adminMetadata } from "@/lib/admin-meta";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/categories">) => adminMetadata(params, "navCategories");

export default async function AdminCategoriesPage() {
  await requireMe("/admin/categories");
  const list = await sellerGet<AdminCategoryList>("/api/admin/categories");
  if (!list) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();
  const name = (c: AdminCategory) => (locale === "th" ? c.nameTh : c.nameEn);
  const parents = list.items.filter((c) => c.parentId === null);
  const parentOptions = (self?: AdminCategory) => [
    { value: "", label: t("cat.topLevel") },
    ...parents.filter((p) => p.id !== self?.id).map((p) => ({ value: p.id, label: name(p) })),
  ];
  const fields = (c?: AdminCategory): AdminField[] => [
    ...(c ? [] : [{ name: "slug", label: t("cat.slug"), type: "text", required: true, maxLength: 60, pattern: "[a-z0-9](?:[a-z0-9\\-]{0,58}[a-z0-9])?", hint: t("slugHint") } as AdminField]),
    { name: "nameTh", label: t("nameTh"), type: "text", required: true, maxLength: 80, defaultValue: c?.nameTh },
    { name: "nameEn", label: t("nameEn"), type: "text", required: true, maxLength: 80, defaultValue: c?.nameEn },
    { name: "icon", label: t("cat.icon"), type: "text", maxLength: 40, nullable: true, defaultValue: c?.icon },
    { name: "parentId", label: t("cat.parent"), type: "select", nullable: true, options: parentOptions(c), defaultValue: c?.parentId ?? "" },
    { name: "sortOrder", label: t("sortOrder"), type: "number", min: 0, max: 9999, defaultValue: c?.sortOrder ?? 0 },
    ...(c
      ? ([
          { name: "isPopular", label: t("cat.popular"), type: "checkbox", defaultValue: c.isPopular },
          { name: "popularPosition", label: t("cat.popularPosition"), type: "number", min: 0, max: 9999, defaultValue: c.popularPosition },
        ] as AdminField[])
      : []),
  ];

  return (
    <>
      <PageTitle
        action={<AdminForm path="/api/admin/categories" label={t("add")} title={t("cat.addTitle")} submit={t("save")} done={t("saved")} fields={fields()} testId="category-add" variant="primary" />}
      >
        {t("navCategories")}
      </PageTitle>
      <p className="mb-3 text-sm text-muted-foreground">{t("cat.note")}</p>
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
                <th>{t("cat.popular")}</th>
                <th>
                  <span className="sr-only">{t("actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((c) => (
                <tr key={c.id} data-testid="admin-category" data-slug={c.slug}>
                  <td className={c.parentId ? "pl-8" : "font-medium"}>
                    {c.parentId ? <span aria-hidden="true">↳ </span> : null}
                    <Link href={`/c/${c.slug}`} className="hover:underline">
                      {name(c)}
                    </Link>
                  </td>
                  <td className="font-mono text-xs">{c.slug}</td>
                  <td>{c.productCount}</td>
                  <td>{c.isPopular ? t("cat.popularAt", { position: c.popularPosition }) : "—"}</td>
                  <td>
                    <div className="flex justify-end gap-2">
                      <AdminForm path={`/api/admin/categories/${c.id}`} method="PATCH" label={t("edit")} title={t("cat.editTitle", { name: name(c) })} submit={t("save")} done={t("saved")} fields={fields(c)} testId="category-edit" />
                      {c.productCount === 0 && c.childCount === 0 ? (
                        <AdminAction
                          path={`/api/admin/categories/${c.id}`}
                          method="DELETE"
                          label={t("delete")}
                          done={t("deleted")}
                          testId="category-delete"
                          dialog={{ title: t("deleteTitle", { name: name(c) }), body: t("deleteBody"), confirm: t("delete") }}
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
    </>
  );
}
