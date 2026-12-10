import type { Shape } from "./data";

/**
 * Generated placeholder artwork (no third-party images): a soft background in
 * the category hue, a simple silhouette in the product colour, and the title.
 */

const escapeXml = (s: string) =>
  s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);

const FONT = "'Noto Sans Thai', 'Leelawadee UI', Tahoma, sans-serif";

const SILHOUETTES: Record<Shape, (fill: string, stroke: string) => string> = {
  shirt: (f, s) =>
    `<path d="M300 210 L360 180 Q400 215 440 180 L500 210 L590 280 L545 345 L500 315 L500 600 L300 600 L300 315 L255 345 L210 280 Z" fill="${f}" stroke="${s}" stroke-width="6" stroke-linejoin="round"/>`,
  device: (f, s) =>
    `<rect x="290" y="160" width="220" height="440" rx="34" fill="${f}" stroke="${s}" stroke-width="6"/><rect x="310" y="200" width="180" height="340" rx="10" fill="#ffffff" opacity="0.35"/><circle cx="400" cy="565" r="14" fill="${s}" opacity="0.5"/>`,
  house: (f, s) =>
    `<path d="M220 380 L400 220 L580 380 Z" fill="${f}" stroke="${s}" stroke-width="6" stroke-linejoin="round"/><rect x="260" y="370" width="280" height="230" fill="${f}" stroke="${s}" stroke-width="6"/><rect x="370" y="470" width="60" height="130" fill="#ffffff" opacity="0.45"/>`,
  bottle: (f, s) =>
    `<rect x="365" y="170" width="70" height="70" rx="10" fill="${s}" opacity="0.7"/><rect x="310" y="235" width="180" height="365" rx="40" fill="${f}" stroke="${s}" stroke-width="6"/><rect x="335" y="360" width="130" height="110" rx="12" fill="#ffffff" opacity="0.5"/>`,
  ball: (f, s) =>
    `<circle cx="400" cy="390" r="200" fill="${f}" stroke="${s}" stroke-width="6"/><path d="M200 390 Q400 300 600 390 M400 190 Q330 390 400 590 M400 190 Q470 390 400 590" fill="none" stroke="${s}" stroke-width="6" opacity="0.55"/>`,
  book: (f, s) =>
    `<rect x="270" y="170" width="270" height="420" rx="10" fill="${f}" stroke="${s}" stroke-width="6"/><rect x="270" y="170" width="40" height="420" fill="${s}" opacity="0.35"/><rect x="340" y="250" width="160" height="20" rx="6" fill="#ffffff" opacity="0.6"/><rect x="340" y="290" width="120" height="14" rx="6" fill="#ffffff" opacity="0.45"/>`,
};

/** Splits a title into at most two lines of ~22 characters, breaking at spaces when possible. */
function titleLines(title: string): string[] {
  const max = 22;
  if (title.length <= max) return [title];
  const cut = title.lastIndexOf(" ", max);
  const first = cut > 8 ? title.slice(0, cut) : title.slice(0, max);
  const rest = title.slice(first.length).trim();
  return [first, rest.length > max ? `${rest.slice(0, max - 1)}…` : rest];
}

export function productSvg(opts: { title: string; brand: string; shape: Shape; hue: number; color?: string; view?: number }) {
  const fill = opts.color ?? `hsl(${opts.hue} 65% 55%)`;
  const stroke = `hsl(${opts.hue} 35% 30%)`;
  const angle = (opts.view ?? 0) * 25;
  const lines = titleLines(opts.title)
    .map((l, i) => `<text x="400" y="${680 + i * 44}" text-anchor="middle" font-size="34" font-weight="600" fill="hsl(${opts.hue} 30% 20%)">${escapeXml(l)}</text>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="800" height="800" font-family="${FONT}">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${opts.hue} 70% 96%)"/><stop offset="1" stop-color="hsl(${opts.hue} 60% 88%)"/></linearGradient></defs>
<rect width="800" height="800" fill="url(#bg)"/>
<g transform="rotate(${angle} 400 390)">${SILHOUETTES[opts.shape](fill, stroke)}</g>
<text x="40" y="70" font-size="28" font-weight="700" fill="hsl(${opts.hue} 35% 35%)">${escapeXml(opts.brand)}</text>
${lines}
</svg>`;
}

/** Artwork only: the banner headline is HTML on top of it, so it can be translated and read by screen readers. */
export function bannerSvg(opts: { hue: number; shape: Shape }) {
  const fill = `hsl(${opts.hue} 70% 60%)`;
  const stroke = `hsl(${opts.hue} 40% 30%)`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 500" width="1600" height="500" font-family="${FONT}">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="hsl(${opts.hue} 55% 22%)"/><stop offset="1" stop-color="hsl(${opts.hue} 60% 45%)"/></linearGradient></defs>
<rect width="1600" height="500" fill="url(#bg)"/>
<circle cx="1330" cy="250" r="260" fill="#ffffff" opacity="0.08"/>
<g transform="translate(930 -140) scale(0.95)">${SILHOUETTES[opts.shape](fill, stroke)}</g>
</svg>`;
}
