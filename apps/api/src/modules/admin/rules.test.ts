import { describe, expect, test } from "bun:test";
import { DomainError } from "../../lib/errors";
import { checkDealWindow, MAX_DEAL_DAYS, overlaps } from "./deals";
import { baht, checkRange } from "./reports";

const code = (run: () => unknown) => {
  try {
    run();
  } catch (err) {
    return err instanceof DomainError ? err.code : "other";
  }
  return null;
};
const at = (iso: string) => new Date(iso);
const NOW = at("2026-12-11T05:00:00Z");

describe("flash deal windows", () => {
  test("end after start, not already over, at most 31 days", () => {
    expect(code(() => checkDealWindow(at("2026-12-11T06:00:00Z"), at("2026-12-12T06:00:00Z"), NOW))).toBeNull();
    // Starting in the past is fine while it has not ended (a deal that runs from now)
    expect(code(() => checkDealWindow(at("2026-12-10T00:00:00Z"), at("2026-12-11T06:00:00Z"), NOW))).toBeNull();
    expect(code(() => checkDealWindow(at("2026-12-12T00:00:00Z"), at("2026-12-12T00:00:00Z"), NOW))).toBe("bad_window");
    expect(code(() => checkDealWindow(at("2026-12-09T00:00:00Z"), at("2026-12-11T05:00:00Z"), NOW))).toBe("in_past");
    const start = at("2026-12-12T00:00:00Z");
    expect(code(() => checkDealWindow(start, new Date(start.getTime() + MAX_DEAL_DAYS * 86_400_000), NOW))).toBeNull();
    expect(code(() => checkDealWindow(start, new Date(start.getTime() + MAX_DEAL_DAYS * 86_400_000 + 1), NOW))).toBe("too_long");
    expect(code(() => checkDealWindow(at("nope"), start, NOW))).toBe("bad_window");
  });

  test("half-open windows: touching ends do not overlap", () => {
    const [a, b, c, d] = ["2026-12-01", "2026-12-05", "2026-12-05", "2026-12-09"].map((s) => at(`${s}T00:00:00Z`)) as [Date, Date, Date, Date];
    expect(overlaps(a, b, c, d)).toBe(false);
    expect(overlaps(a, at("2026-12-06T00:00:00Z"), c, d)).toBe(true);
    expect(overlaps(c, d, a, at("2026-12-06T00:00:00Z"))).toBe(true);
  });
});

describe("report ranges", () => {
  test("inclusive days, 366 at most, real dates only", () => {
    expect(checkRange("2026-12-11", "2026-12-11")).toBe(1);
    expect(checkRange("2024-01-01", "2024-12-31")).toBe(366); // leap year
    expect(code(() => checkRange("2025-01-01", "2026-01-02"))).toBe("range_too_long");
    expect(code(() => checkRange("2026-02-01", "2026-01-31"))).toBe("bad_range");
    expect(code(() => checkRange("2026-02-30", "2026-03-01"))).toBe("bad_date");
  });

  test("money in baht with two decimals", () => {
    expect(baht(0)).toBe("0.00");
    expect(baht(123456)).toBe("1234.56");
    expect(baht(-5)).toBe("-0.05");
  });
});
