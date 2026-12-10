import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { MockPaymentDto } from "@repo/contracts";
import { MockPayView } from "@/components/checkout/mock-pay-view";
import { ApiError, apiGet } from "@/lib/api";
import { requireMe } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/pay/mock/[ref]">): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "MockPay" });
  return { title: t("metaTitle"), robots: { index: false } };
}

/** Plays a payment provider's hosted page (ADR-002). Only the payer can open it. */
export default async function MockPayPage({ params }: PageProps<"/[locale]/pay/mock/[ref]">) {
  const { locale, ref } = await params;
  setRequestLocale(locale);
  await connection();
  await requireMe(`/pay/mock/${ref}`);
  let payment: MockPaymentDto | null = null;
  try {
    payment = await apiGet<MockPaymentDto>(`/api/payments/mock/${encodeURIComponent(ref)}`, { auth: true, allow404: true });
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 422)) throw err;
  }
  if (!payment) notFound();
  return (
    <div className="mx-auto w-full max-w-md px-4 py-10">
      <MockPayView payment={payment} />
    </div>
  );
}
