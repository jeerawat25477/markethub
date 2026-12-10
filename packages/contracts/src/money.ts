/**
 * Money is always an integer amount in the currency's minor unit (satang for THB)
 * plus an ISO-4217 currency code. Never use floats for money.
 */
export type CurrencyCode = "THB";

export const CURRENCIES: Record<CurrencyCode, { minorUnits: number }> = {
  THB: { minorUnits: 2 },
};

export type Money = { amount: number; currency: CurrencyCode };

export function assertMinorAmount(amount: number): void {
  if (!Number.isSafeInteger(amount)) throw new RangeError(`Money amount must be an integer, got ${amount}`);
}

/** Format a minor-unit amount for display, e.g. 129900 THB -> "฿1,299.00". */
export function formatMoney(amount: number, currency: CurrencyCode = "THB", locale = "th-TH"): string {
  assertMinorAmount(amount);
  const { minorUnits } = CURRENCIES[currency];
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: minorUnits,
    maximumFractionDigits: minorUnits,
  }).format(amount / 10 ** minorUnits);
}
