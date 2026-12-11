"use client";

import { MAX_PRODUCT_IMAGES, MAX_SELLER_IMAGE_BYTES, SELLER_IMAGE_TYPES, type SellerProductDetail } from "@repo/contracts";
import { ArrowLeft, ArrowRight, Trash2, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { ProductImage } from "@/components/catalog/product-image";
import { apiSend } from "@/lib/client-api";
import { uploadFile } from "@/lib/upload";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";
import { errorKey } from "./error-text";
import { Panel, smallButton } from "./ui";

/** Upload (presigned PUT), order and remove product pictures. Thumbnails arrive from the worker. */
export function ImagesPanel({ product, onChange }: { product: SellerProductDetail; onChange: (p: SellerProductDetail) => void }) {
  const t = useTranslations("Seller");
  const te = useTranslations("Seller.errors");
  const hydrated = useHydrated();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const readOnly = product.status === "archived";
  const images = product.images;
  const waiting = images.some((i) => i.status === "pending");

  // Poll a few times while the worker makes thumbnails
  useEffect(() => {
    if (!waiting) return;
    let tries = 0;
    const timer = setInterval(async () => {
      tries += 1;
      const { data } = await apiSend<SellerProductDetail>("GET", `/api/seller/products/${product.id}`);
      if (data && !data.images.some((i) => i.status === "pending")) onChange(data);
      if (tries >= 10) clearInterval(timer);
    }, 2000);
    return () => clearInterval(timer);
  }, [waiting, product.id, onChange]);

  async function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])].slice(0, MAX_PRODUCT_IMAGES - images.length);
    e.target.value = "";
    if (!files.length) return;
    setBusy(true);
    let latest: SellerProductDetail | null = null;
    for (const file of files) {
      if (!(SELLER_IMAGE_TYPES as readonly string[]).includes(file.type)) {
        toast.error(te("unsupported_type"));
        continue;
      }
      if (file.size > MAX_SELLER_IMAGE_BYTES) {
        toast.error(te("too_large"));
        continue;
      }
      const up = await uploadFile("product_image", file);
      if ("error" in up) {
        toast.error(te(errorKey(up.error)));
        continue;
      }
      const { data, error } = await apiSend<SellerProductDetail>("POST", `/api/seller/products/${product.id}/images`, { key: up.key, alt: product.title.slice(0, 200) });
      if (error) toast.error(te(errorKey(error.code)));
      else latest = data;
    }
    setBusy(false);
    if (latest) onChange(latest);
  }

  async function move(index: number, by: -1 | 1) {
    const ids = images.map((i) => i.id);
    [ids[index], ids[index + by]] = [ids[index + by]!, ids[index]!];
    setBusy(true);
    const { data, error } = await apiSend<SellerProductDetail>("PUT", `/api/seller/products/${product.id}/images/order`, { imageIds: ids });
    setBusy(false);
    if (error) return void toast.error(te(errorKey(error.code)));
    onChange(data);
  }

  async function remove(id: string) {
    setBusy(true);
    const { data, error } = await apiSend<SellerProductDetail>("DELETE", `/api/seller/products/${product.id}/images/${id}`);
    setBusy(false);
    if (error) return void toast.error(te(errorKey(error.code)));
    onChange(data);
  }

  return (
    <Panel
      title={t("imagesTitle")}
      action={
        !readOnly && images.length < MAX_PRODUCT_IMAGES ? (
          <>
            <input
              ref={input}
              type="file"
              accept={SELLER_IMAGE_TYPES.join(",")}
              multiple
              className="sr-only"
              onChange={onFiles}
              data-testid="image-input"
              aria-label={t("uploadImages")}
              tabIndex={-1}
            />
            <button type="button" className={smallButton} disabled={busy || !hydrated} onClick={() => input.current?.click()}>
              <Upload className="size-4" aria-hidden /> {busy ? t("uploading") : t("uploadImages")}
            </button>
          </>
        ) : null
      }
    >
      <p className="mb-3 text-xs text-muted-foreground">{t("imagesHint", { max: MAX_PRODUCT_IMAGES })}</p>
      {images.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noImages")}</p>
      ) : (
        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {images.map((img, i) => (
            <li key={img.id} className={cn("rounded-lg border p-2", img.status === "failed" && "border-destructive")} data-testid="image-item" data-status={img.status}>
              <div className="relative aspect-square overflow-hidden rounded-md bg-muted">
                <ProductImage src={img.thumbUrl ?? img.url} alt={img.alt} fill sizes="160px" className="object-contain" />
                {i === 0 ? <span className="absolute top-1 left-1 rounded bg-background/90 px-1.5 py-0.5 text-xs font-medium">{t("mainImage")}</span> : null}
              </div>
              <p className={cn("mt-1 text-xs", img.status === "failed" ? "text-destructive" : "text-muted-foreground")}>{t(`imageStatus.${img.status}`)}</p>
              {!readOnly ? (
                <div className="mt-1 flex justify-between gap-1">
                  <button type="button" className={smallButton} disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={t("moveEarlier")}>
                    <ArrowLeft className="size-3.5" aria-hidden />
                  </button>
                  <button type="button" className={smallButton} disabled={busy || i === images.length - 1} onClick={() => move(i, 1)} aria-label={t("moveLater")}>
                    <ArrowRight className="size-3.5" aria-hidden />
                  </button>
                  <button type="button" className={smallButton} disabled={busy} onClick={() => remove(img.id)} aria-label={t("removeImage")}>
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
