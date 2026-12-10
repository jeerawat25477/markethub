"use client";

import { ZoomIn } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { ImageDto } from "@repo/contracts";
import { ProductImage } from "@/components/catalog/product-image";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Main image with hover zoom (pointer devices) and a full-screen dialog (tap or Enter). */
export function Gallery({ images, index, onIndexChange, title }: { images: ImageDto[]; index: number; onIndexChange: (i: number) => void; title: string }) {
  const t = useTranslations("Product");
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [open, setOpen] = useState(false);
  const current = images[index] ?? images[0];
  if (!current) return <div className="aspect-square rounded-lg bg-page" />;

  return (
    <section aria-label={t("gallery")} className="flex flex-col gap-3 md:flex-row-reverse">
      <button
        type="button"
        aria-label={t("zoom")}
        onClick={() => setOpen(true)}
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse") return;
          const r = e.currentTarget.getBoundingClientRect();
          setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
        }}
        onPointerLeave={() => setZoom(null)}
        className="relative aspect-square flex-1 cursor-zoom-in overflow-hidden rounded-lg bg-surface ring-1 ring-border focus-visible:outline-2 focus-visible:outline-cta"
      >
        <ProductImage
          src={current.url}
          alt={current.alt}
          fill
          priority
          sizes="(min-width: 1024px) 40vw, (min-width: 768px) 50vw, 100vw"
          className="object-contain transition-transform duration-150"
          style={zoom ? { transform: "scale(2)", transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
        />
        <ZoomIn className="absolute right-2 bottom-2 size-5 text-muted-foreground" aria-hidden />
      </button>

      {images.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto md:flex-col md:overflow-visible">
          {images.map((img, i) => (
            <li key={img.url}>
              <button
                type="button"
                aria-label={t("showImage", { n: i + 1 })}
                aria-current={i === index}
                onClick={() => onIndexChange(i)}
                onMouseEnter={() => onIndexChange(i)}
                className={cn(
                  "relative block size-16 overflow-hidden rounded-md bg-surface ring-1 ring-border focus-visible:outline-2 focus-visible:outline-cta",
                  i === index && "ring-2 ring-cta",
                )}
              >
                <ProductImage src={img.url} alt="" fill sizes="64px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-[min(90vw,48rem)] p-2 sm:max-w-[min(90vw,48rem)]">
          <DialogTitle className="sr-only">{title}</DialogTitle>
          <div className="relative aspect-square w-full">
            <ProductImage src={current.url} alt={current.alt} fill sizes="90vw" className="object-contain" />
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
