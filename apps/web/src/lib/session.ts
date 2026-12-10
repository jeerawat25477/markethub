import "server-only";
import type { MeResponse } from "@repo/contracts";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getPathname } from "@/i18n/navigation";
import { apiGet } from "./api";

/** The signed-in user, or null. Reads the visitor's session cookie; never cached. */
export const getMe = () => apiGet<MeResponse>("/api/account/me", { auth: true });

/**
 * For pages that need a session: returns the user or redirects to sign-in, which
 * brings them back to `path` (a locale-free path such as "/account/addresses").
 */
export async function requireMe(path: string): Promise<MeResponse> {
  const me = await getMe();
  if (me) return me;
  const locale = await getLocale();
  return redirect({ href: { pathname: "/sign-in", query: { next: getPathname({ href: path, locale }) } }, locale });
}
