import { describe, expect, test } from "bun:test";
import { can, hasRole, roleOf, toLocale } from "./index";

describe("roles", () => {
  test("treats users without a known role as customers", () => {
    expect(hasRole({ role: null }, "customer")).toBe(true);
    expect(roleOf({ role: "superuser" })).toBe("customer");
    expect(hasRole({}, "admin")).toBe(false);
  });

  test("matches any of the given roles", () => {
    expect(hasRole({ role: "seller" }, "admin", "seller")).toBe(true);
  });

  test("rejects anonymous and banned users", () => {
    expect(hasRole(null, "customer")).toBe(false);
    expect(hasRole({ role: "admin", banned: true }, "admin")).toBe(false);
  });
});

describe("can", () => {
  test("grants by role", () => {
    expect(can({ role: "customer" }, "account:manage")).toBe(true);
    expect(can({ role: "customer" }, "store:manage")).toBe(false);
    expect(can({ role: "seller" }, "store:manage")).toBe(true);
    expect(can({ role: "seller" }, "users:manage")).toBe(false);
    expect(can({ role: "admin" }, "users:manage")).toBe(true);
  });

  test("denies anonymous and banned users", () => {
    expect(can(undefined, "account:manage")).toBe(false);
    expect(can({ role: "admin", banned: true }, "account:manage")).toBe(false);
  });
});

test("toLocale falls back to Thai", () => {
  expect(toLocale("en")).toBe("en");
  expect(toLocale("fr")).toBe("th");
  expect(toLocale(undefined)).toBe("th");
});
