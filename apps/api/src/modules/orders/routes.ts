import { Elysia } from "elysia";
import {
  CheckoutErrorResponse,
  ErrorResponse,
  OrderDetailDto,
  OrderIdParams,
  OrderList,
  OrderListQuery,
  PlaceOrderBody,
  PlaceOrderResponse,
  ReceivedParams,
  CancelBody,
  CreateReturnBody,
} from "@repo/contracts";
import { db } from "@repo/db";
import { guarded } from "../../lib/errors";
import { confirmReceipt } from "./fulfillment";
import { IdempotencyError, idempotent } from "../../lib/idempotency";
import { storage } from "../../lib/services";
import { authPlugin } from "../../lib/session";
import { RATE_RULES, rateLimitPlugin } from "../../lib/rate-limit";
import { checkoutGuarded } from "../checkout/routes";
import { placeOrder } from "./place";
import * as q from "./queries";
import { cancelSellerOrder } from "./cancel";
import { requestReturn } from "../returns/actions";

const urlFor = (key: string) => storage.publicUrl(key);

/** Orders of the signed-in user. Placing one needs an `Idempotency-Key` header. */
export const orderRoutes = new Elysia({ prefix: "/api/orders" })
  .use(authPlugin)
  .use(rateLimitPlugin)
  .guard({ auth: true }, (app) =>
    app
      .post(
        "/",
        ({ user, body, request, status }) =>
          checkoutGuarded(async () => {
            try {
              const { body: result } = await idempotent(
                { userId: user.id, scope: "orders.create", key: request.headers.get("idempotency-key"), request: body },
                (tx) => placeOrder(tx, user.id, body.sessionId, urlFor),
              );
              return result;
            } catch (err) {
              if (err instanceof IdempotencyError) return status(err.status, { error: err.code }) as never;
              throw err;
            }
          }, status),
        {
          rateLimit: RATE_RULES.placeOrder,
          body: PlaceOrderBody,
          response: { 200: PlaceOrderResponse, 400: ErrorResponse, 401: ErrorResponse, 404: ErrorResponse, 409: CheckoutErrorResponse, 422: ErrorResponse, 429: ErrorResponse },
        },
      )
      .get("/", ({ user, query }) => q.listOrders(user.id, Math.floor(query.page ?? 1), urlFor), {
        query: OrderListQuery,
        response: { 200: OrderList, 401: ErrorResponse },
      })
      .get(
        "/:id",
        async ({ user, params, status }) => (await q.getOrder(user.id, params.id, urlFor)) ?? status(404, { error: "not_found" }),
        { params: OrderIdParams, response: { 200: OrderDetailDto, 401: ErrorResponse, 404: ErrorResponse } },
      )
      // The buyer confirms a parcel arrived (shipped → delivered)
      .post(
        "/:id/seller-orders/:sellerOrderId/received",
        ({ user, params, status }) =>
          guarded(async () => {
            await db.transaction((tx) => confirmReceipt(tx, user.id, params.id, params.sellerOrderId));
            return (await q.getOrder(user.id, params.id, urlFor))!;
          }, status),
        { params: ReceivedParams, response: { 200: OrderDetailDto, 401: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse } },
      )
      // The buyer cancels one store's part before it is packed; refunded at once (ADR-042)
      .post(
        "/:id/seller-orders/:sellerOrderId/cancel",
        ({ user, params, body, status }) =>
          guarded(async () => {
            await db.transaction((tx) =>
              cancelSellerOrder(tx, params.sellerOrderId, { by: "customer", userId: user.id, orderId: params.id }, body.reason.trim()),
            );
            return (await q.getOrder(user.id, params.id, urlFor))!;
          }, status),
        { rateLimit: RATE_RULES.feedback, params: ReceivedParams, body: CancelBody, response: { 200: OrderDetailDto, 401: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse } },
      )
      // The buyer asks to return items of a delivered store part (ADR-043)
      .post(
        "/:id/seller-orders/:sellerOrderId/returns",
        ({ user, params, body, status }) =>
          guarded(async () => {
            await db.transaction((tx) => requestReturn(tx, user.id, params.id, params.sellerOrderId, body));
            return (await q.getOrder(user.id, params.id, urlFor))!;
          }, status),
        { rateLimit: RATE_RULES.feedback, params: ReceivedParams, body: CreateReturnBody, response: { 200: OrderDetailDto, 401: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse } },
      ),
  );
