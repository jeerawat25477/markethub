import type { Dashboard } from "@repo/contracts";
import { money } from "@/lib/catalog";

/**
 * Paid sales per Bangkok day: one series, so one hue and no legend. Thin bars anchored to
 * the baseline with rounded tops, a native tooltip per bar (wide hit area), a recessive
 * baseline, and the same numbers as a table for screen readers and keyboard users.
 */
export function SalesChart({ daily, locale, labels }: { daily: Dashboard["daily"]; locale: string; labels: { title: string; table: string; date: string; sales: string; orders: string } }) {
  const W = 720;
  const H = 180;
  const max = Math.max(1, ...daily.map((d) => d.sales));
  const slot = W / Math.max(1, daily.length);
  const bar = Math.max(2, Math.min(18, slot - 2));
  const day = (iso: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  const every = Math.ceil(daily.length / 8);

  return (
    <figure className="space-y-2">
      <figcaption className="text-sm font-medium">{labels.title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H + 22}`} className="h-auto w-full" role="img" aria-label={labels.title} data-testid="sales-chart">
        {daily.map((d, i) => {
          const h = d.sales === 0 ? 0 : Math.max(2, (d.sales / max) * H);
          const x = i * slot;
          return (
            <g key={d.date}>
              <title>{`${day(d.date)}: ${money({ amount: d.sales, currency: "THB" }, locale)} · ${d.orders} ${labels.orders}`}</title>
              {/* Hit area wider than the bar */}
              <rect x={x} y={0} width={slot} height={H} fill="transparent" />
              {h > 0 ? (
                <path
                  d={`M${x + (slot - bar) / 2},${H} v${-(h - Math.min(4, h / 2))} q0,${-Math.min(4, h / 2)} ${Math.min(4, bar / 2)},${-Math.min(4, h / 2)} h${bar - 2 * Math.min(4, bar / 2)} q${Math.min(4, bar / 2)},0 ${Math.min(4, bar / 2)},${Math.min(4, h / 2)} v${h - Math.min(4, h / 2)} z`}
                  className="fill-sky-700 dark:fill-sky-400"
                />
              ) : null}
              {i % every === 0 ? (
                <text x={x + slot / 2} y={H + 16} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                  {day(d.date)}
                </text>
              ) : null}
            </g>
          );
        })}
        <line x1={0} x2={W} y1={H + 0.5} y2={H + 0.5} className="stroke-border" />
      </svg>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">{labels.table}</summary>
        <table className="mt-2 w-full text-sm [&_td]:py-1 [&_th]:py-1 [&_th]:text-left [&_th]:font-medium">
          <thead>
            <tr>
              <th>{labels.date}</th>
              <th className="text-right">{labels.sales}</th>
              <th className="text-right">{labels.orders}</th>
            </tr>
          </thead>
          <tbody>
            {daily.map((d) => (
              <tr key={d.date} className="border-t">
                <td>{day(d.date)}</td>
                <td className="text-right tabular-nums">{money({ amount: d.sales, currency: "THB" }, locale)}</td>
                <td className="text-right tabular-nums">{d.orders}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
