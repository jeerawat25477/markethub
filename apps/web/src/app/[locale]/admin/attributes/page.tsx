import { getLocale, getTranslations } from "next-intl/server";
import type { AdminAttribute, AdminAttributeList } from "@repo/contracts";
import { AdminAction } from "@/components/admin/admin-action";
import { type AdminField, AdminForm } from "@/components/admin/admin-form";
import { Empty, PageTitle, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { adminMetadata } from "@/lib/admin-meta";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/attributes">) => adminMetadata(params, "navAttributes");

export default async function AdminAttributesPage() {
  await requireMe("/admin/attributes");
  const list = await sellerGet<AdminAttributeList>("/api/admin/attributes");
  if (!list) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();
  const fields = (a?: AdminAttribute): AdminField[] => [
    ...(a ? [] : [{ name: "code", label: t("attr.code"), type: "text", required: true, maxLength: 30, pattern: "[a-z][a-z0-9_]{1,29}", hint: t("attr.codeHint") } as AdminField]),
    { name: "nameTh", label: t("nameTh"), type: "text", required: true, maxLength: 60, defaultValue: a?.nameTh },
    { name: "nameEn", label: t("nameEn"), type: "text", required: true, maxLength: 60, defaultValue: a?.nameEn },
    { name: "isVariantAxis", label: t("attr.axis"), type: "checkbox", defaultValue: a?.isVariantAxis ?? false },
    { name: "sortOrder", label: t("sortOrder"), type: "number", min: 0, max: 9999, defaultValue: a?.sortOrder ?? 0 },
  ];

  return (
    <>
      <PageTitle action={<AdminForm path="/api/admin/attributes" label={t("add")} title={t("attr.addTitle")} submit={t("save")} done={t("saved")} fields={fields()} testId="attribute-add" variant="primary" />}>
        {t("navAttributes")}
      </PageTitle>
      <p className="mb-3 text-sm text-muted-foreground">{t("attr.note")}</p>
      {list.items.length === 0 ? (
        <Empty>{t("empty")}</Empty>
      ) : (
        <div className={tableWrap}>
          <table className={tableClass}>
            <thead>
              <tr>
                <th>{t("name")}</th>
                <th>{t("attr.code")}</th>
                <th>{t("attr.kind")}</th>
                <th>{t("attr.usage")}</th>
                <th>
                  <span className="sr-only">{t("actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((a) => (
                <tr key={a.id} data-testid="admin-attribute" data-code={a.code}>
                  <td className="font-medium">{locale === "th" ? a.nameTh : a.nameEn}</td>
                  <td className="font-mono text-xs">{a.code}</td>
                  <td>{a.isVariantAxis ? t("attr.axisShort") : t("attr.spec")}</td>
                  <td>{a.usage}</td>
                  <td>
                    <div className="flex justify-end gap-2">
                      <AdminForm path={`/api/admin/attributes/${a.id}`} method="PATCH" label={t("edit")} title={t("attr.editTitle", { code: a.code })} submit={t("save")} done={t("saved")} fields={fields(a)} testId="attribute-edit" />
                      {a.usage === 0 ? (
                        <AdminAction
                          path={`/api/admin/attributes/${a.id}`}
                          method="DELETE"
                          label={t("delete")}
                          done={t("deleted")}
                          testId="attribute-delete"
                          dialog={{ title: t("deleteTitle", { name: a.code }), body: t("deleteBody"), confirm: t("delete") }}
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
