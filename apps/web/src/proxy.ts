import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

// Next 16 renamed middleware.ts to proxy.ts. This one only resolves the locale.
export default createMiddleware(routing);

export const config = {
  // Skip the API (rewritten to Elysia), Next internals and files with an extension
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
