import { describe, expect, test } from "bun:test";
import { commission, commissionReversal, returnLineAmount } from "./index";

describe("commission", () => {
  test("half-up of the items amount", () => {
    expect(commission(10_000, 500)).toBe(500); // ฿100 at 5% = ฿5
    expect(commission(1_010, 500)).toBe(51); // 50.5 → 51
    expect(commission(1_009, 500)).toBe(50); // 50.45 → 50
    expect(commission(0, 500)).toBe(0);
    expect(commission(12_345, 0)).toBe(0);
  });
});

describe("returnLineAmount", () => {
  const line = { lineTotalAmount: 1_000, couponAmount: 1, quantity: 3 }; // paid 999

  test("a unit at a time adds up to exactly what was paid", () => {
    const first = returnLineAmount(line, 1);
    const second = returnLineAmount(line, 1, { quantity: 1, amount: first });
    const third = returnLineAmount(line, 1, { quantity: 2, amount: first + second });
    expect([first, second, third]).toEqual([333, 333, 333]);
    expect(first + second + third).toBe(999);
  });

  test("uneven units: the last return takes the remainder", () => {
    const l = { lineTotalAmount: 1_000, couponAmount: 0, quantity: 3 };
    const a = returnLineAmount(l, 2); // 666.67 → 667
    expect(a).toBe(667);
    expect(returnLineAmount(l, 1, { quantity: 2, amount: a })).toBe(333);
  });

  test("the whole line at once is what was paid, coupon share taken off", () => {
    expect(returnLineAmount(line, 3)).toBe(999);
    expect(returnLineAmount({ lineTotalAmount: 60_000, couponAmount: 10_000, quantity: 1 }, 1)).toBe(50_000);
  });

  test("nothing to return gives nothing", () => {
    expect(returnLineAmount(line, 0)).toBe(0);
  });
});

describe("commissionReversal", () => {
  const order = { commissionAmount: 2_500, itemsAfterDiscounts: 50_000 };

  test("the same share of the fee as of the items", () => {
    expect(commissionReversal(order, 10_000)).toBe(500);
    expect(commissionReversal(order, 1)).toBe(0); // 0.05 → 0
  });

  test("refunding everything, in parts, gives back the whole fee and never more", () => {
    const a = commissionReversal(order, 16_667);
    const b = commissionReversal(order, 16_667, { items: 16_667, commission: a });
    const c = commissionReversal(order, 16_666, { items: 33_334, commission: a + b });
    expect(a + b + c).toBe(2_500);
    expect(commissionReversal(order, 1, { items: 50_000, commission: 2_500 })).toBe(0);
  });

  test("no fee, nothing back", () => {
    expect(commissionReversal({ commissionAmount: 0, itemsAfterDiscounts: 100 }, 100)).toBe(0);
  });
});
