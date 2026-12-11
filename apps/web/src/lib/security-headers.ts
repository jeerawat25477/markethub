/**
 * Security headers for every page (ADR-056). A fixed CSP without nonces: a nonce makes
 * every page dynamic, and the public pages rely on the data cache. Inline scripts stay
 * allowed (Next's bootstrap and JSON-LD), so the CSP's job here is to pin where code,
 * images and requests may come from and to forbid framing.
 * Pure: next.config.ts calls it at build time, and it is unit-tested.
 */
export type SecurityHeaderInput = {
  /** Public site origin; https turns on HSTS and upgrade-insecure-requests. */
  appUrl: string;
  /** Where product and banner images are served (STORAGE_PUBLIC_URL). */
  storagePublicUrl?: string;
  /** Where the browser PUTs uploads (presigned URLs: STORAGE_PUBLIC_ENDPOINT or STORAGE_ENDPOINT). */
  storageUploadUrl?: string;
  dev: boolean;
};

const originOf = (url?: string) => {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

export function contentSecurityPolicy({ appUrl, storagePublicUrl, storageUploadUrl, dev }: SecurityHeaderInput): string {
  const images = originOf(storagePublicUrl);
  const uploads = originOf(storageUploadUrl);
  const https = appUrl.startsWith("https://");
  const directives: [string, ...(string | null | false)[]][] = [
    ["default-src", "'self'"],
    ["script-src", "'self'", "'unsafe-inline'", dev && "'unsafe-eval'"],
    ["style-src", "'self'", "'unsafe-inline'"],
    ["img-src", "'self'", "data:", "blob:", images],
    ["font-src", "'self'"],
    ["connect-src", "'self'", uploads, images],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'none'"],
  ];
  if (https) directives.push(["upgrade-insecure-requests"]);
  return directives
    .map(([name, ...values]) => [name, ...new Set(values.filter((v): v is string => !!v))].join(" "))
    .join("; ");
}

export function securityHeaders(input: SecurityHeaderInput): { key: string; value: string }[] {
  const headers = [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(input) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
  // Only over https: a browser that saw HSTS on http://localhost would break local dev
  if (input.appUrl.startsWith("https://") && !input.dev) {
    headers.push({ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" });
  }
  return headers;
}
