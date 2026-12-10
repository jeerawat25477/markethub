import { describe, expect, test } from "bun:test";
import { formatMoney } from "./money";

describe("formatMoney", () => {
  test("formats satang as baht", () => {
    expect(formatMoney(129900)).toBe("฿1,299.00");
    expect(formatMoney(5)).toBe("฿0.05");
  });

  test("uses the requested locale", () => {
    // Intl puts a non-breaking space between the code and the amount
    expect(formatMoney(129900, "THB", "en-US")).toBe("THB\u00a01,299.00");
  });

  test("rejects non-integer amounts", () => {
    expect(() => formatMoney(12.5)).toThrow(RangeError);
  });
});
