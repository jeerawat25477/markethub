/** Message keys (namespace "Auth.errors") for Better Auth error codes and API error codes. */
const KNOWN = {
  INVALID_EMAIL_OR_PASSWORD: "invalidCredentials",
  INVALID_EMAIL: "invalidEmail",
  INVALID_PASSWORD: "invalidPassword",
  USER_ALREADY_EXISTS: "emailTaken",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "emailTaken",
  EMAIL_NOT_VERIFIED: "emailNotVerified",
  PASSWORD_TOO_SHORT: "passwordTooShort",
  PASSWORD_TOO_LONG: "passwordTooLong",
  INVALID_TOKEN: "invalidToken",
  TOKEN_EXPIRED: "invalidToken",
  BANNED_USER: "banned",
  SESSION_EXPIRED: "sessionExpired",
  CREDENTIAL_ACCOUNT_NOT_FOUND: "invalidCredentials",
  address_limit: "addressLimit",
  postal_code_mismatch: "postalMismatch",
  unknown_subdistrict: "postalMismatch",
  not_found: "notFound",
} as const;

export type AuthErrorKey = (typeof KNOWN)[keyof typeof KNOWN] | "tooManyRequests" | "network" | "unknown";

/** Maps an error from authClient or our API (code and HTTP status) to a message key. */
export function authErrorKey(error: { code?: string | null; status?: number } | null | undefined): AuthErrorKey {
  if (!error) return "unknown";
  if (error.status === 429) return "tooManyRequests";
  const code = error.code ?? "";
  if (code in KNOWN) return KNOWN[code as keyof typeof KNOWN];
  if (error.status === 0) return "network";
  return "unknown";
}
