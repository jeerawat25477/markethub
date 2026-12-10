import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Webhook signatures, shaped like Stripe's: header `t=<unix seconds>,v1=<hex HMAC-SHA256
 * of "<t>.<raw body>">`. The worker signs (as the mock gateway) and the API verifies.
 */
export const SIGNATURE_HEADER = "x-mock-signature";
export const SIGNATURE_TOLERANCE_SECONDS = 300;

const mac = (secret: string, timestamp: number, body: string) => createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

export function signWebhook(secret: string, body: string, timestamp = Math.floor(Date.now() / 1000)): string {
  return `t=${timestamp},v1=${mac(secret, timestamp, body)}`;
}

/** True when the header was made with `secret` for exactly this body, within the tolerance. */
export function verifyWebhookSignature(secret: string, body: string, header: string | null, now = Math.floor(Date.now() / 1000)): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  const timestamp = Number(parts.t);
  if (!Number.isInteger(timestamp) || !parts.v1 || !/^[0-9a-f]{64}$/.test(parts.v1)) return false;
  if (Math.abs(now - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = Buffer.from(mac(secret, timestamp, body), "hex");
  return timingSafeEqual(expected, Buffer.from(parts.v1, "hex"));
}

/** The JSON the mock gateway posts for a payment result (read back by the API provider). */
export const mockWebhookBody = (e: { eventId: string; providerRef: string; outcome: "succeeded" | "failed"; amount: number }) =>
  JSON.stringify({ id: e.eventId, type: `payment.${e.outcome}`, data: { ref: e.providerRef, amount: e.amount } });
