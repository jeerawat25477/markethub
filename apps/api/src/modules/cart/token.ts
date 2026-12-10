import { createHash, randomBytes } from "node:crypto";

/** Guest cart cookie. The browser keeps a random token; the database keeps only its hash. */
export const CART_COOKIE = "mh.cart";
export const GUEST_CART_DAYS = 30;

export const newGuestToken = () => randomBytes(32).toString("base64url");
export const hashGuestToken = (token: string) => createHash("sha256").update(token).digest("hex");
/** Anything else in the cookie (tampering, old formats) is treated as no cart. */
export const isGuestToken = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);

/** Reads the guest token from a Cookie header. */
export function guestTokenFrom(cookieHeader: string | null | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === CART_COOKIE) {
      const value = rest.join("=");
      return isGuestToken(value) ? value : null;
    }
  }
  return null;
}
