import { Elysia } from "elysia";
import { CheckoutErrorResponse, ErrorResponse, OrderDetailDto, OrderIdParams, OrderList, OrderListQuery, PlaceOrderBody, PlaceOrderResponse } from "@repo/contracts";
import { IdempotencyError, idempotent } from "../../lib/idempotency";
import { storage } from "../../lib/services";
import { authPlugin } from "../../lib/session";
import { checkoutGuarded } from "../checkout/routes";
import { placeOrder } from "./place";
import * as q from "./queries";

const urlFor = (key: string) => storage.publicUrl(key);

/** Orders of the signed-in user. Placing one needs an `Idempotency-Key` header. */
export const orderRoutes = new Elysia({ prefix: "/api/orders" })
  .use(authPlugin)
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
      ),
  );
