"use client";

import type { SellerMetaDto, SellerProductDetail } from "@repo/contracts";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { Link } from "@/i18n/navigation";
import { apiSend } from "@/lib/client-api";
import { useHydrated } from "@/lib/use-hydrated";
import { errorKey } from "./error-text";
import { ImagesPanel } from "./images-panel";
import { ProductBasicsForm } from "./product-basics-form";
import { Panel, primaryButton, secondaryButton, StatusPill } from "./ui";
import { VariantsPanel } from "./variants-panel";

/** One product: status and publishing, details, pictures, variants and stock. */
export function ProductEditor({ initial, meta }: { initial: SellerProductDetail; meta: SellerMetaDto }) {
  const t = useTranslations("Seller");
  const te = useTranslations("Seller.errors");
  const hydrated = useHydrated();
  const [product, setProduct] = useState(initial);
  const [busy, setBusy] = useState(false);
  const onChange = useCallback((p: SellerProductDetail) => setProduct(p), []);

  // "publish" sends the product for review (ADR-045); an admin puts it on sale
  async function setStatus(action: "publish" | "unpublish" | "archive") {
    setBusy(true);
    const path = `/api/seller/products/${product.id}${action === "archive" ? "" : action === "publish" ? "/submit" : "/unpublish"}`;
    const { data, error } = await apiSend<SellerProductDetail>(action === "archive" ? "DELETE" : "POST", path);
    setBusy(false);
    if (error) return void toast.error(te(errorKey(error.code)));
    setProduct(data);
    toast.success(t(`${action}Done`));
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href="/seller/products" className="text-sm text-muted-foreground hover:underline">
            ← {t("productsTitle")}
          </Link>
          <h1 className="mt-1 text-2xl font-semibold break-words">{product.title}</h1>
          <div className="mt-1 flex items-center gap-2 text-sm">
            <span data-testid="product-status">
              <StatusPill status={product.status} label={t(`status.${product.status}`)} />
            </span>
            {product.status === "active" ? (
              <Link href={`/p/${product.slug}`} className="underline underline-offset-4 hover:no-underline" data-testid="view-in-store">
                {t("viewInStore")}
              </Link>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {product.status === "draft" || product.status === "rejected" ? (
            <button type="button" className={primaryButton} disabled={busy || !hydrated || product.publishIssues.length > 0} onClick={() => setStatus("publish")} data-testid="publish">
              {t(product.status === "rejected" ? "resubmit" : "publish")}
            </button>
          ) : null}
          {product.status === "pending_review" ? (
            <button type="button" className={secondaryButton} disabled={busy || !hydrated} onClick={() => setStatus("unpublish")} data-testid="withdraw">
              {t("withdraw")}
            </button>
          ) : null}
          {product.status === "active" ? (
            <button type="button" className={secondaryButton} disabled={busy || !hydrated} onClick={() => setStatus("unpublish")} data-testid="unpublish">
              {t("unpublish")}
            </button>
          ) : null}
          {product.status === "archived" ? (
            <button type="button" className={secondaryButton} disabled={busy || !hydrated} onClick={() => setStatus("unpublish")}>
              {t("restore")}
            </button>
          ) : (
            <button type="button" className={secondaryButton} disabled={busy || !hydrated} onClick={() => setStatus("archive")} data-testid="archive">
              {t("archive")}
            </button>
          )}
        </div>
      </header>
      {product.status === "pending_review" ? (
        <p role="status" className="rounded-md border bg-amber-50 px-3 py-2 text-sm text-amber-950" data-testid="review-pending">
          {t("pendingNotice")}
        </p>
      ) : null}
      {product.status === "rejected" && product.rejectReason ? (
        <div role="status" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm" data-testid="review-rejected">
          <p className="font-medium text-destructive">{t("rejectedNotice")}</p>
          <p className="whitespace-pre-line">{product.rejectReason}</p>
        </div>
      ) : null}
      {(product.status === "draft" || product.status === "rejected") && product.publishIssues.length > 0 ? (
        <div role="status" className="rounded-md border bg-amber-50 px-3 py-2 text-sm text-amber-950" data-testid="publish-issues">
          <p className="font-medium">{t("beforePublish")}</p>
          <ul className="list-disc pl-5">
            {product.publishIssues.map((issue) => (
              <li key={issue}>{t(`issue.${issue}`)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <ImagesPanel product={product} onChange={onChange} />
      <VariantsPanel product={product} onChange={onChange} />
      <Panel title={t("detailsTitle")}>
        <ProductBasicsForm key={product.id} meta={meta} product={product} onSaved={onChange} />
      </Panel>
    </div>
  );
}
