import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Server-side address of Elysia. Read at build time for rewrites, so the Docker
// build passes it as a build arg.
const apiUrl = process.env.API_INTERNAL_URL ?? "http://localhost:4000";
const storagePublicUrl = process.env.STORAGE_PUBLIC_URL;

const nextConfig: NextConfig = {
  // Produces a minimal server bundle for the Docker image
  output: "standalone",
  // Workspace packages ship TypeScript source
  transpilePackages: ["@repo/contracts", "@repo/ui"],
  images: {
    // Product photos live in object storage under public/ (STORAGE_PUBLIC_URL)
    remotePatterns: storagePublicUrl ? [new URL(`${storagePublicUrl.replace(/\/+$/, "")}/public/**`)] : [],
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
