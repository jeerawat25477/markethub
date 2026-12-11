import { randomBytes } from "node:crypto";
import { Elysia } from "elysia";
import { ErrorResponse, MockCompleteBody, WebhookResult, MockCompleteResponse, MockPaymentDto, PaymentRefParams } from "@repo/contracts";
import { enqueueOutbox } from "../../lib/outbox";
import { authPlugin } from "../../lib/session";
import { RATE_RULES, rateLimitPlugin } from "../../lib/rate-limit";
import { mockPayment } from "../orders/queries";
import { paymentProvider } from "./provider";
import { PaymentNotFound, settle } from "./settle";

/**
 * Payments. The webhook is the only way a payment result reaches the shop; the mock
 * gateway routes play the provider's hosted page (ADR-002) and report through it too.
 */
export const paymentRoutes = new Elysia({ prefix: "/api/payments" })
  .post(
    "/webhook/:provider",
    async ({ params, request, body, status }) => {
      if (params.provider !== paymentProvider.name) return status(404, { error: "not_found" });
      const event = paymentProvider.parseWebhook(request.headers, typeof body === "string" ? body : "");
      if (!event) return status(401, { error: "bad_signature" });
      try {
        return { result: await settle(event) };
      } catch (err) {
        if (err instanceof PaymentNotFound) return status(404, { error: "not_found" });
        throw err;
      }
    },
    { parse: "text", response: { 200: WebhookResult, 401: ErrorResponse, 404: ErrorResponse } },
  )
  .use(authPlugin)
  .use(rateLimitPlugin)
  .guard({ auth: true }, (app) =>
    app
      .get(
        "/mock/:ref",
        async ({ user, params, status }) => (paymentProvider.name === "mock" && (await mockPayment(user.id, params.ref))) || status(404, { error: "not_found" }),
        { params: PaymentRefParams, response: { 200: MockPaymentDto, 401: ErrorResponse, 404: ErrorResponse } },
      )
      .post(
        "/mock/:ref/complete",
        async ({ user, params, body, status }) => {
          const payment = paymentProvider.name === "mock" ? await mockPayment(user.id, params.ref) : null;
          if (!payment) return status(404, { error: "not_found" });
          if (!payment.payable) return status(409, { error: "not_payable" });
          // Like a real gateway, the result arrives later as a signed webhook (sent by the worker)
          await enqueueOutbox("payment.mock_webhook", {
            eventId: `evt_${randomBytes(12).toString("base64url")}`,
            providerRef: payment.ref,
            outcome: body.outcome,
            amount: payment.amount.amount,
          });
          return { orderId: payment.orderId };
        },
        { rateLimit: RATE_RULES.pay, params: PaymentRefParams, body: MockCompleteBody, response: { 200: MockCompleteResponse, 401: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse } },
      ),
  );

