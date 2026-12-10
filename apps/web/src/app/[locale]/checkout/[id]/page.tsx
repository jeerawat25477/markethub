import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { CheckoutDto } from "@repo/contracts";
import { CheckoutView } from "@/components/checkout/checkout-view";
import { Link } from "@/i18n/navigation";
import { ApiError, apiGet } from "@/lib/api";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/checkout/[id]">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Checkout" });
  return { title: t("metaTitle"), robots: { index: false } };
}

/** Signed-in only, per user and never cached (proxy.ts). Prices come from the API's quote. */
export default async function CheckoutPage({ params }: PageProps<"/[locale]/checkout/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await connection();
  await requireMe(`/checkout/${id}`);
  const t = await getTranslations("Checkout");

  let checkout: CheckoutDto | null = null;
  try {
    checkout = await apiGet<CheckoutDto>(`/api/checkout/sessions/${encodeURIComponent(id)}`, { auth: true });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    if (err.status === 404 || err.status === 422) notFound();
    if (err.status !== 409) throw err;
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      <h1 className="mb-4 text-2xl font-semibold">{t("title")}</h1>
      {checkout ? (
        <CheckoutView initial={checkout} />
      ) : (
        <div className="rounded-lg border bg-surface p-6 text-center" data-testid="checkout-closed">
          <p className="font-semibold">{t("closedTitle")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("closedBody")}</p>
          <Link href="/cart" className="mt-4 inline-block text-sm font-medium underline underline-offset-4 hover:no-underline">
            {t("backToCart")}
          </Link>
        </div>
      )}
    </div>
  );
}
