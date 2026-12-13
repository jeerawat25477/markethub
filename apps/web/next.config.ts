import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { securityHeaders } from "./src/lib/security-headers";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Server-side address of Elysia. Read at build time for rewrites, so the Docker
// build passes it as a build arg.
const apiUrl = process.env.API_INTERNAL_URL ?? "http://localhost:4000";
const storagePublicUrl = process.env.STORAGE_PUBLIC_URL;
// Security headers are fixed at build time too (Docker build args, like API_INTERNAL_URL)
const headersForPages = securityHeaders({
  appUrl: process.env.APP_URL || "http://localhost:3000", // "" when the build arg is unset
  storagePublicUrl,
  storageUploadUrl: process.env.STORAGE_PUBLIC_ENDPOINT || process.env.STORAGE_ENDPOINT,
  dev: process.env.NODE_ENV === "development",
});

const nextConfig: NextConfig = {
  // Produces a minimal server bundle for the Docker image
  output: "standalone",
  // Workspace packages ship TypeScript source
  transpilePackages: ["@repo/contracts", "@repo/ui"],
  images: {
    // Product photos live in object storage under public/ (STORAGE_PUBLIC_URL)
    remotePatterns: storagePublicUrl ? [new URL(`${storagePublicUrl.replace(/\/+$/, "")}/public/**`)] : [],
  },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: headersForPages }];
  },
  async rewrites() {
    return {
      // Same origin for the browser: /api/* (incl. Better Auth cookies) goes to Elysia
      beforeFiles: [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default withNextIntl(nextConfig);
