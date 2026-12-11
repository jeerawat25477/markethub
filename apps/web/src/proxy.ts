import type { NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);

/**
 * Pages whose HTML depends on who is signed in. Shared caches (CDN, proxies) must never
 * store them, or one shopper could see another's account (master prompt §8).
 */
const PRIVATE = /^(\/en)?\/(account|cart|checkout|pay|sell|seller|admin|sign-in|sign-up|verify-email|forgot-password|reset-password)(\/|$)/;

// Next 16 renamed middleware.ts to proxy.ts. Resolves the locale and marks private pages.
export default function proxy(request: NextRequest) {
  const response = intl(request);
  if (PRIVATE.test(request.nextUrl.pathname)) response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  // Skip the API (rewritten to Elysia), Next internals and files with an extension
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
