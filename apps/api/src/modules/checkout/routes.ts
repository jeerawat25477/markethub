import { Elysia, t } from "elysia";
import {
  CheckoutCreated,
  CheckoutDto,
  CheckoutErrorResponse,
  CheckoutIdParams,
  CouponErrorResponse,
  CreateCheckoutBody,
  ErrorResponse,
  UpdateCheckoutBody,
} from "@repo/contracts";
import { storage } from "../../lib/services";
import { authPlugin } from "../../lib/session";
import { RATE_RULES, rateLimitPlugin } from "../../lib/rate-limit";
import { listAddresses } from "../account/queries";
import { CouponRejected } from "../coupons/resolve";
import * as q from "./queries";

const urlFor = (key: string) => storage.publicUrl(key);

/** Turns checkout domain errors into JSON error responses. */
export async function checkoutGuarded<T>(run: () => Promise<T>, status: (code: never, body: never) => unknown) {
  try {
    return await run();
  } catch (err) {
    if (err instanceof q.CheckoutError) return status(err.status as never, { error: err.code, ...(err.blockers ? { blockers: err.blockers } : {}) } as never) as never;
    if (err instanceof CouponRejected) return status(422 as never, { error: "coupon_rejected", reason: err.reason } as never) as never;
    throw err;
  }
}

const view = async (userId: string, id: string) => {
  let session = await q.getSession(userId, id);
  const addresses = await listAddresses(userId); // default first
  // An address added after the session started (none existed then) is taken up on the next view
  if (!session.addressId && addresses[0]) session = await q.adoptAddress(session, addresses[0].id);
  return q.toCheckoutDto(await q.buildQuote(session, urlFor), addresses);
};

const errors = { 401: ErrorResponse, 404: ErrorResponse, 409: CheckoutErrorResponse, 422: t.Union([ErrorResponse, CouponErrorResponse]) };

/** Checkout of the signed-in user: the whole cart, or one variant (Buy Now). */
export const checkoutRoutes = new Elysia({ prefix: "/api/checkout" })
  .use(authPlugin)
  .use(rateLimitPlugin)
  .guard({ auth: true }, (app) =>
    app
      .post("/sessions", ({ user, body, status }) => checkoutGuarded(async () => ({ id: await q.createSession(user.id, body) }), status), {
        rateLimit: RATE_RULES.checkout,
        body: CreateCheckoutBody,
        response: { 200: CheckoutCreated, ...errors },
      })
      .get("/sessions/:id", ({ user, params, status }) => checkoutGuarded(() => view(user.id, params.id), status), {
        params: CheckoutIdParams,
        response: { 200: CheckoutDto, ...errors },
      })
      .patch(
        "/sessions/:id",
        ({ user, params, body, status }) =>
          checkoutGuarded(async () => {
            await q.updateSession(user.id, params.id, body);
            return view(user.id, params.id);
          }, status),
        { rateLimit: RATE_RULES.checkout, params: CheckoutIdParams, body: UpdateCheckoutBody, response: { 200: CheckoutDto, ...errors } },
      ),
  );
