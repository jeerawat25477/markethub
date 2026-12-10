import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { CartDto } from "@repo/contracts";
import { CartView } from "@/components/cart/cart-view";
import { apiGet } from "@/lib/api";

export async function generateMetadata({ params }: PageProps<"/[locale]/cart">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Cart" });
  return { title: t("metaTitle"), robots: { index: false } };
}

/** Per visitor (guest cookie or session): rendered on every request and never cached (proxy.ts). */
export default async function CartPage({ params }: PageProps<"/[locale]/cart">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await connection();
  const t = await getTranslations("Cart");
  const cart = await apiGet<CartDto>("/api/cart", { auth: true });
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6">
      <h1 className="mb-4 text-2xl font-semibold">{t("title")}</h1>
      <CartView initial={cart!} />
    </div>
  );
}
