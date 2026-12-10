import { describe, expect, test } from "bun:test";
import { hasRole } from "./index";

describe("hasRole", () => {
  test("treats users without a role as customers", () => {
    expect(hasRole({ role: null }, "customer")).toBe(true);
    expect(hasRole({}, "admin")).toBe(false);
  });

  test("matches any of the given roles", () => {
    expect(hasRole({ role: "seller" }, "admin", "seller")).toBe(true);
  });

  test("rejects anonymous users", () => {
    expect(hasRole(null, "customer")).toBe(false);
  });
});
