import { Elysia } from "elysia";
import { ErrorResponse, MyReturnList, OrderDetailDto, ReturnIdParams, ShipBackBody } from "@repo/contracts";
import { db } from "@repo/db";
import { sql } from "drizzle-orm";
import { rows, type Tx } from "../cart/queries";
import { guarded } from "../../lib/errors";
import { storage } from "../../lib/services";
import { authPlugin } from "../../lib/session";
import { RATE_RULES, rateLimitPlugin } from "../../lib/rate-limit";
import { getOrder } from "../orders/queries";
import { cancelReturn, shipBack } from "./actions";
import { listMine } from "./queries";

const urlFor = (key: string) => storage.publicUrl(key);
const errors = { 401: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse };

/** The buyer's returns. Asking for one lives under the order (`/api/orders/:id/seller-orders/:sellerOrderId/returns`). */
export const returnRoutes = new Elysia({ prefix: "/api/returns" })
  .use(authPlugin)
  .use(rateLimitPlugin)
  .guard({ auth: true }, (app) =>
    app
      .get("/", ({ user }) => listMine(user.id), { response: { 200: MyReturnList, 401: ErrorResponse } })
      .post(
        "/:id/ship-back",
        ({ user, params, body, status }) =>
          guarded(async () => {
            const orderId = await db.transaction(async (tx) => {
              await shipBack(tx, user.id, params.id, body.carrier, body.trackingNumber);
              return orderOf(tx, params.id);
            });
            return (await getOrder(user.id, orderId, urlFor))!;
          }, status),
        { rateLimit: RATE_RULES.feedback, params: ReturnIdParams, body: ShipBackBody, response: { 200: OrderDetailDto, ...errors } },
      )
      .post(
        "/:id/cancel",
        ({ user, params, status }) =>
          guarded(async () => {
            const orderId = await db.transaction(async (tx) => {
              await cancelReturn(tx, user.id, params.id);
              return orderOf(tx, params.id);
            });
            return (await getOrder(user.id, orderId, urlFor))!;
          }, status),
        { params: ReturnIdParams, response: { 200: OrderDetailDto, ...errors } },
      ),
  );

async function orderOf(tx: Tx, returnId: string) {
  const [r] = await rows<{ orderId: string }>(sql`select order_id as "orderId" from returns where id = ${returnId}`, tx);
  return r!.orderId;
}
