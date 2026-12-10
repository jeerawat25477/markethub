import { describe, expect, test } from "bun:test";
import { authErrorKey } from "./auth-errors";
import { formatPhone, isThaiPhone, normalizePhone } from "./phone";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  test("keeps paths on this site", () => {
    expect(safeNext("/account/addresses")).toBe("/account/addresses");
    expect(safeNext("/en/account?tab=1")).toBe("/en/account?tab=1");
  });
  test("rejects other sites and tricks", () => {
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "account", "/x\n", "", null, undefined]) {
      expect(safeNext(bad)).toBeNull();
    }
  });
  test("rejects the auth pages themselves", () => {
    expect(safeNext("/sign-in?next=/account")).toBeNull();
    expect(safeNext("/en/reset-password")).toBeNull();
    expect(safeNext("/sign-inner")).toBe("/sign-inner");
  });
});

describe("authErrorKey", () => {
  test("maps Better Auth and API codes", () => {
    expect(authErrorKey({ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 })).toBe("invalidCredentials");
    expect(authErrorKey({ code: "EMAIL_NOT_VERIFIED", status: 403 })).toBe("emailNotVerified");
    expect(authErrorKey({ code: "postal_code_mismatch", status: 422 })).toBe("postalMismatch");
  });
  test("rate limiting wins over the code", () => {
    expect(authErrorKey({ code: "INVALID_EMAIL_OR_PASSWORD", status: 429 })).toBe("tooManyRequests");
  });
  test("unknown codes fall back", () => {
    expect(authErrorKey({ code: "SOMETHING_NEW", status: 500 })).toBe("unknown");
    expect(authErrorKey(null)).toBe("unknown");
  });
});

describe("phone", () => {
  test("normalizes and validates Thai numbers", () => {
    expect(normalizePhone("081-234 5678")).toBe("0812345678");
    expect(isThaiPhone("0812345678")).toBe(true);
    expect(isThaiPhone("021234567")).toBe(true);
    expect(isThaiPhone("12345")).toBe(false);
  });
  test("formats for display", () => {
    expect(formatPhone("0812345678")).toBe("081-234-5678");
    expect(formatPhone("021234567")).toBe("02-123-4567");
  });
});
