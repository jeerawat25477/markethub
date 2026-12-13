import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { brand } from "@/config/brand";
import { routing } from "./routing";

/** Messages say `{brand}` for the marketplace name, so renaming it in packages/config/src/brand.ts is enough. */
function withBrand(messages: Record<string, unknown>) {
  return JSON.parse(JSON.stringify(messages).replaceAll("{brand}", JSON.stringify(brand.name).slice(1, -1)));
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  return {
    locale,
    timeZone: "Asia/Bangkok",
    messages: withBrand((await import(`../../messages/${locale}.json`)).default),
  };
});
