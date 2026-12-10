import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["th", "en"],
  defaultLocale: "th",
  // Thai URLs have no prefix (/), English uses /en
  localePrefix: "as-needed",
  // Thai is the default for everyone; the browser language does not redirect to /en
  localeDetection: false,
});

export type Locale = (typeof routing.locales)[number];
