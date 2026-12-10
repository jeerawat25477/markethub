import { describe, expect, test } from "bun:test";
import { signWebhook, verifyWebhookSignature } from "./webhook-signature";

const secret = "s".repeat(40);
const body = JSON.stringify({ id: "evt_1", type: "payment.succeeded" });

describe("webhook signature", () => {
  test("accepts its own signature", () => {
    expect(verifyWebhookSignature(secret, body, signWebhook(secret, body))).toBe(true);
  });

  test("rejects another secret, a changed body, a missing or malformed header", () => {
    const header = signWebhook(secret, body);
    expect(verifyWebhookSignature("x".repeat(40), body, header)).toBe(false);
    expect(verifyWebhookSignature(secret, body.replace("succeeded", "failed"), header)).toBe(false);
    expect(verifyWebhookSignature(secret, body, null)).toBe(false);
    expect(verifyWebhookSignature(secret, body, "t=abc,v1=zz")).toBe(false);
  });

  test("rejects an old signature (replay) and accepts one inside the tolerance", () => {
    const now = 1_800_000_000;
    expect(verifyWebhookSignature(secret, body, signWebhook(secret, body, now - 301), now)).toBe(false);
    expect(verifyWebhookSignature(secret, body, signWebhook(secret, body, now - 299), now)).toBe(true);
  });
});
