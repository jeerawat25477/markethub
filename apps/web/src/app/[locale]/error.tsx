"use client";

import { useTranslations } from "next-intl";

/** Catches failures inside the locale layout (e.g. the API is down) and offers a retry. */
export default function Error({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useTranslations("Listing");
  return (
    <div role="alert" className="mx-auto my-10 flex w-full max-w-lg flex-col items-center gap-2 rounded-lg bg-surface p-8 text-center shadow-card">
      <h1 className="text-lg font-semibold">{t("errorTitle")}</h1>
      <p className="text-sm text-muted-foreground">{t("errorBody")}</p>
      <button type="button" onClick={() => retry()} className="mt-2 rounded-md bg-cta px-4 py-2 text-sm font-semibold text-cta-foreground hover:bg-cta-hover">
        {t("retry")}
      </button>
    </div>
  );
}
