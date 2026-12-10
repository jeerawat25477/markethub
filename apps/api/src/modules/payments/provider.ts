import { randomBytes } from "node:crypto";
import { SIGNATURE_HEADER, verifyWebhookSignature } from "@repo/queue";
import { env } from "../../env";

/** A payment result reported by the provider's webhook. */
export type ProviderEvent = {
  eventId: string;
  providerRef: string;
  type: "payment.succeeded" | "payment.failed";
  amount: number;
};

/**
 * What the order logic needs from a payment provider (ADR-002). Swapping the mock for
 * Stripe/Omise means a new implementation of this interface, not changes to orders.
 */
export interface PaymentProvider {
  readonly name: string;
  /** Starts a payment; the shopper is sent to `redirectUrl` to pay. */
  createPayment(input: { orderId: string; number: string; amount: number }): Promise<{ providerRef: string; redirectUrl: string }>;
  /** Where to send the shopper to pay an existing pending payment. */
  payUrl(providerRef: string): string;
  /** Checks the signature and reads the event; null when it is not authentic. */
  parseWebhook(headers: Headers, rawBody: string): ProviderEvent | null;
  /** Returns money to the payer. */
  refund(input: { providerRef: string; amount: number }): Promise<{ refundRef: string }>;
}

const token = (bytes = 18) => randomBytes(bytes).toString("base64url");

/** Simulated gateway: a page in the web app plays the provider; no money ever moves. */
export const mockProvider: PaymentProvider = {
  name: "mock",
  async createPayment() {
    const providerRef = `mock_${token()}`;
    return { providerRef, redirectUrl: this.payUrl(providerRef) };
  },
  payUrl: (providerRef) => `${env.APP_URL}/pay/mock/${providerRef}`,
  parseWebhook(headers, rawBody) {
    if (!verifyWebhookSignature(env.MOCK_PAYMENT_SECRET, rawBody, headers.get(SIGNATURE_HEADER))) return null;
    const body = JSON.parse(rawBody) as { id?: unknown; type?: unknown; data?: { ref?: unknown; amount?: unknown } };
    if (typeof body.id !== "string" || typeof body.data?.ref !== "string" || !Number.isInteger(body.data?.amount)) return null;
    if (body.type !== "payment.succeeded" && body.type !== "payment.failed") return null;
    return { eventId: body.id, providerRef: body.data.ref, type: body.type, amount: body.data.amount as number };
  },
  async refund() {
    return { refundRef: `mock_rf_${token()}` };
  },
};

export const paymentProvider: PaymentProvider = { mock: mockProvider }[env.PAYMENT_PROVIDER];

