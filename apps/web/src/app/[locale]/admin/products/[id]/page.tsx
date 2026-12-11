import { getLocale, getTranslations } from "next-intl/server";
import type { AdminProductDetail } from "@repo/contracts";
import { AdminAction } from "@/components/admin/admin-action";
import { Facts, PageTitle, tableClass, tableWrap } from "@/components/admin/ui";
import { NoAccess } from "@/components/seller/no-access";
import { Panel, StatusPill } from "@/components/seller/ui";
import { Link } from "@/i18n/navigation";
import { adminMetadata } from "@/lib/admin-meta";
import { money } from "@/lib/catalog";
import { formatDateTime } from "@/lib/orders";
import { sellerGet } from "@/lib/seller";
import { requireMe } from "@/lib/session";

export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/products/[id]">) => adminMetadata(params, "navProducts");

export default async function AdminProductPage({ params }: PageProps<"/[locale]/admin/products/[id]">) {
  const { id } = await params;
  await requireMe(`/admin/products/${id}`);
  const p = await sellerGet<AdminProductDetail>(`/api/admin/products/${id}`);
  if (!p) return <NoAccess kind="admin" />;
  const t = await getTranslations("Admin");
  const locale = await getLocale();

  return (
    <>
      <Link href="/admin/products" className="text-sm text-muted-foreground hover:underline">
        ← {t("navProducts")}
      </Link>
      <PageTitle
        action={
          <div className="flex flex-wrap gap-2">
            {p.status === "active" || p.isFeatured ? (
              <AdminAction
                path={`/api/admin/products/${p.id}/featured`}
                method="PUT"
                body={{ featured: !p.isFeatured }}
                label={t(p.isFeatured ? "home.unfeature" : "home.feature")}
                done={t("saved")}
                variant="secondary"
                testId="product-feature"
              />
            ) : null}
            {p.status === "pending_review" ? (
              <AdminAction path={`/api/admin/products/${p.id}/approve`} label={t("products.approve")} done={t("products.approved")} variant="primary" testId="product-approve" />
            ) : null}
            {p.status !== "rejected" ? (
              <AdminAction
                path={`/api/admin/products/${p.id}/reject`}
                label={t(p.status === "active" ? "products.takeDown" : "products.reject")}
                done={t("products.rejected")}
                variant="secondary"
                testId="product-reject"
                dialog={{ title: t(p.status === "active" ? "products.takeDownTitle" : "products.rejectTitle", { title: p.title }), body: t("products.rejectBody"), confirm: t("products.confirmReject"), reason: true }}
              />
            ) : null}
          </div>
        }
      >
        {p.title}
      </PageTitle>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span data-testid="product-status">
          <StatusPill status={p.status} label={t(`products.tab.${p.status}`)} />
        </span>
        {p.status === "active" ? (
          <Link href={`/p/${p.slug}`} className="underline underline-offset-4">
            {t("products.viewInStore")}
          </Link>
        ) : null}
      </div>
      {p.rejectReason ? <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm">{t("reasonShown", { reason: p.rejectReason })}</p> : null}
      <Panel>
        <Facts
          rows={[
            [t("products.store"), <Link key="s" href={`/admin/stores/${p.store.id}`} className="underline underline-offset-4">{p.store.name}</Link>],
            [t("products.category"), locale === "th" ? p.category.nameTh : p.category.nameEn],
            [t("products.brand"), p.brand ?? "—"],
            [t("products.submittedAt"), p.submittedAt ? formatDateTime(p.submittedAt, locale) : "—"],
            [t("products.reviewed"), p.reviewedAt ? `${formatDateTime(p.reviewedAt, locale)} · ${p.reviewedBy ?? "—"}` : "—"],
          ]}
        />
      </Panel>
      {p.images.length ? (
        <Panel title={t("products.images")}>
          <ul className="flex flex-wrap gap-2">
            {p.images.map((img) => (
              <li key={img.url}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={img.alt} className="size-32 rounded-md border object-cover" />
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      <Panel title={t("products.description")}>
        <p className="text-sm whitespace-pre-line">{p.description || "—"}</p>
      </Panel>
      <div className={tableWrap}>
        <table className={tableClass}>
          <thead>
            <tr>
              <th>SKU</th>
              <th>{t("products.options")}</th>
              <th className="text-right">{t("products.price")}</th>
              <th className="text-right">{t("products.available")}</th>
            </tr>
          </thead>
          <tbody>
            {p.variants.map((v) => (
              <tr key={v.sku} className={v.isActive ? "" : "text-muted-foreground line-through"}>
                <td className="font-mono text-xs">{v.sku}</td>
                <td>{Object.entries(v.options).map(([k, val]) => `${k}: ${val}`).join(" · ") || "—"}</td>
                <td className="text-right tabular-nums">
                  {money(v.price, locale)}
                  {v.compareAt ? <span className="ml-1 text-xs text-muted-foreground line-through">{money(v.compareAt, locale)}</span> : null}
                </td>
                <td className="text-right tabular-nums">{v.available}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
