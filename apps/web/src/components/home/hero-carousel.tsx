"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { usePrefersReducedMotion } from "@/hooks/use-browser";
import type { HomeResponse } from "@repo/contracts";
import { ProductImage } from "@/components/catalog/product-image";
import { Link } from "@/i18n/navigation";
import { pickName } from "@/lib/catalog";
import { cn } from "@/lib/utils";

const INTERVAL_MS = 6000;

/** Auto-advancing hero. Pauses on hover/focus, has a pause button, and respects reduced motion. */
export function HeroCarousel({ banners }: { banners: HomeResponse["banners"] }) {
  const t = useTranslations("Home");
  const locale = useLocale();
  const [index, setIndex] = useState(0);
  const reducedMotion = usePrefersReducedMotion();
  // null = the user has not chosen; then autoplay unless they prefer reduced motion
  const [userPlaying, setUserPlaying] = useState<boolean | null>(null);
  const playing = userPlaying ?? !reducedMotion;
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    if (!playing || hovered || banners.length < 2) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % banners.length), INTERVAL_MS);
    return () => clearInterval(id);
  }, [playing, hovered, banners.length]);

  if (!banners.length) return null;
  const go = (i: number) => setIndex((i + banners.length) % banners.length);

  return (
    <section
      aria-roledescription="carousel"
      aria-label={pickName(banners[index]!.title, locale)}
      className="relative overflow-hidden rounded-lg shadow-card"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
    >
      <div className="relative aspect-[16/7] sm:aspect-[16/5]">
        {banners.map((b, i) => (
          <div
            key={b.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} / ${banners.length}`}
            aria-hidden={i !== index}
            inert={i !== index}
            className={cn("absolute inset-0 transition-opacity duration-500", i === index ? "opacity-100" : "opacity-0")}
          >
            <ProductImage src={b.image.url} alt="" fill priority={i === 0} sizes="(min-width: 1280px) 1248px, 100vw" className="object-cover object-left" />
            {/* Text sits in HTML (not only in the image) so it is translatable and readable */}
            <div className="absolute inset-0 flex flex-col justify-center gap-2 bg-gradient-to-r from-black/45 to-transparent px-6 text-white sm:px-12">
              <h2 className="max-w-xl text-xl font-bold sm:text-4xl">{pickName(b.title, locale)}</h2>
              <p className="max-w-xl text-sm sm:text-lg">{pickName(b.subtitle, locale)}</p>
              <Link
                href={b.href}
                className="mt-2 w-fit rounded-md bg-cta px-4 py-2 text-sm font-semibold text-cta-foreground hover:bg-cta-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                {t("shopNow")}
              </Link>
            </div>
          </div>
        ))}
      </div>
      {banners.length > 1 && (
        <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-full bg-black/40 p-1 text-white">
          <button type="button" aria-label={t("heroPrev")} onClick={() => go(index - 1)} className="rounded-full p-1.5 hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white">
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          {banners.map((b, i) => (
            <button
              key={b.id}
              type="button"
              aria-label={t("heroGoTo", { n: i + 1 })}
              aria-current={i === index}
              onClick={() => go(i)}
              className="p-1 focus-visible:outline-2 focus-visible:outline-white"
            >
              <span className={cn("block size-2 rounded-full", i === index ? "bg-white" : "bg-white/50")} />
            </button>
          ))}
          <button type="button" aria-label={t("heroNext")} onClick={() => go(index + 1)} className="rounded-full p-1.5 hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white">
            <ChevronRight className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            aria-label={playing ? t("heroPause") : t("heroPlay")}
            onClick={() => setUserPlaying(!playing)}
            className="rounded-full p-1.5 hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white"
          >
            {playing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
          </button>
        </div>
      )}
    </section>
  );
}
