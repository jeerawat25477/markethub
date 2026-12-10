import type { CartDto } from "@repo/contracts";

/** Units in the cart as stored (what the header badge shows). */
export const cartUnits = (cart: Pick<CartDto, "groups">) =>
  cart.groups.reduce((sum, g) => sum + g.lines.reduce((s, l) => s + l.quantity, 0), 0);

/** "สี: ขาว · ขนาด: S" */
export const optionsLabel = (options: { name: { th: string; en: string }; value: string }[], locale: string) =>
  options.map((o) => `${locale === "en" ? o.name.en : o.name.th}: ${o.value}`).join(" · ");

/** Localized sign-in URL that comes back to where the visitor is now. */
export function signInHere(signInPath: string) {
  const here = window.location.pathname + window.location.search;
  return `${signInPath}?next=${encodeURIComponent(here)}`;
}
