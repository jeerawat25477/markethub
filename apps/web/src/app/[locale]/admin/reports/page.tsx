import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { PageTitle } from "@/components/admin/ui";
import { ReportForm } from "@/components/admin/report-form";
import { adminMetadata } from "@/lib/admin-meta";
import { requireMe } from "@/lib/session";

export const generateMetadata = ({ params }: PageProps<"/[locale]/admin/reports">) => adminMetadata(params, "navReports");

/** Today in Bangkok (UTC+7, no daylight saving) as YYYY-MM-DD. */
function bangkokToday() {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}

export default async function AdminReportsPage() {
  await requireMe("/admin/reports");
  await connection();
  const t = await getTranslations("Admin");
  const today = bangkokToday();
  return (
    <>
      <PageTitle>{t("navReports")}</PageTitle>
      <p className="text-sm text-muted-foreground">{t("report.intro")}</p>
      <ReportForm today={today} monthStart={`${today.slice(0, 8)}01`} />
    </>
  );
}
