/** Strips spaces, dashes and dots people type in phone numbers; the API wants digits only. */
export const normalizePhone = (input: string) => input.replace(/[\s\-.()]/g, "");
export const isThaiPhone = (digits: string) => /^0[0-9]{8,9}$/.test(digits);

/** 0812345678 → 081-234-5678, 021234567 → 02-123-4567 */
export function formatPhone(digits: string) {
  if (/^0[689][0-9]{8}$/.test(digits)) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  if (/^02[0-9]{7}$/.test(digits)) return `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5)}`;
  if (/^0[0-9]{8}$/.test(digits)) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return digits;
}
