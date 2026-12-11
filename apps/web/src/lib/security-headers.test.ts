import { describe, expect, test } from "bun:test";
import { contentSecurityPolicy, securityHeaders } from "./security-headers";

const base = { appUrl: "http://localhost:3000", dev: false };
const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `) || d === name);

describe("contentSecurityPolicy", () => {
  test("allows storage origins for images and uploads only", () => {
    const csp = contentSecurityPolicy({
      ...base,
      storagePublicUrl: "https://cdn.example.com/public/x",
      storageUploadUrl: "https://acc.r2.cloudflarestorage.com",
    });
    expect(directive(csp, "img-src")).toBe("img-src 'self' data: blob: https://cdn.example.com");
    expect(directive(csp, "connect-src")).toBe("connect-src 'self' https://acc.r2.cloudflarestorage.com https://cdn.example.com");
    expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(csp, "object-src")).toBe("object-src 'none'");
  });
  test("no storage configured, bad URLs and duplicates are dropped", () => {
    expect(directive(contentSecurityPolicy(base), "img-src")).toBe("img-src 'self' data: blob:");
    const same = contentSecurityPolicy({ ...base, storagePublicUrl: "http://localhost:9000/b", storageUploadUrl: "http://localhost:9000" });
    expect(directive(same, "connect-src")).toBe("connect-src 'self' http://localhost:9000");
    expect(directive(contentSecurityPolicy({ ...base, storagePublicUrl: "not a url" }), "img-src")).toBe("img-src 'self' data: blob:");
  });
  test("eval only in dev; upgrade-insecure-requests only on https", () => {
    expect(directive(contentSecurityPolicy({ ...base, dev: true }), "script-src")).toContain("'unsafe-eval'");
    expect(directive(contentSecurityPolicy(base), "script-src")).toBe("script-src 'self' 'unsafe-inline'");
    expect(contentSecurityPolicy(base)).not.toContain("upgrade-insecure-requests");
    expect(contentSecurityPolicy({ ...base, appUrl: "https://shop.example" })).toContain("upgrade-insecure-requests");
  });
});

describe("securityHeaders", () => {
  const keys = (h: { key: string }[]) => h.map((x) => x.key);
  test("HSTS only for an https production site", () => {
    expect(keys(securityHeaders(base))).not.toContain("Strict-Transport-Security");
    expect(keys(securityHeaders({ ...base, appUrl: "https://shop.example", dev: true }))).not.toContain("Strict-Transport-Security");
    expect(keys(securityHeaders({ ...base, appUrl: "https://shop.example" }))).toContain("Strict-Transport-Security");
    expect(keys(securityHeaders(base))).toEqual(expect.arrayContaining(["Content-Security-Policy", "X-Content-Type-Options", "Referrer-Policy", "X-Frame-Options"]));
  });
});
