import { Elysia } from "elysia";
import {
  AddToCartBody,
  AddToCartResponse,
  ApplyCouponBody,
  CartCount,
  CartDto,
  CouponErrorResponse,
  ErrorResponse,
  StoreIdParams,
  UpdateCartLineBody,
  VariantIdParams,
} from "@repo/contracts";
import { db } from "@repo/db";
import { checkTypedCode, CouponRejected, resolveCoupons } from "../coupons/resolve";
import { auth } from "../../lib/auth";
import { storage } from "../../lib/services";
import { RATE_RULES, rateLimitPlugin } from "../../lib/rate-limit";
import { env } from "../../env";
import * as q from "./queries";
import { CART_COOKIE, GUEST_CART_DAYS, guestTokenFrom, hashGuestToken, newGuestToken } from "./token";

const PRIVATE = "private, no-store";
const urlFor = (key: string) => storage.publicUrl(key);
const secure = env.APP_URL.startsWith("https://");

export const guestCookie = (token: string, maxAge = GUEST_CART_DAYS * 86_400) =>
  `${CART_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;

/**
 * Whose cart this request is about: the signed-in user's, else the guest token's.
 * `create` makes the cart (and the guest cookie) on first write.
 */
async function resolveCart(headers: Headers, setHeaders: Record<string, unknown>, create: boolean) {
  const session = await auth.api.getSession({ headers });
  if (session) {
    const owner = { userId: session.user.id };
    return create ? q.ensureCart(owner) : q.findCartId(owner);
  }
  let token = guestTokenFrom(headers.get("cookie"));
  if (!token && !create) return null;
  token ??= newGuestToken();
  const owner = { guestHash: hashGuestToken(token) };
  if (!create) return q.findCartId(owner);
  setHeaders["set-cookie"] = guestCookie(token); // new, or a refreshed 30-day expiry
  return q.ensureCart(owner);
}

const zero = { amount: 0, currency: "THB" as const };
const EMPTY: CartDto = { groups: [], summary: { itemCount: 0, subtotal: zero, discount: zero, coupon: zero, total: zero }, hasIssues: false };

async function view(cartId: string | null): Promise<CartDto> {
  if (!cartId) return EMPTY;
  const lines = await q.loadLines(cartId);
  const inCart = new Set(lines.map((l) => l.storeId));
  // Only stores still in the cart; a code stays saved in case the shopper adds back
  const chosen = Object.fromEntries(Object.entries(await q.cartCoupons(cartId)).filter(([storeId]) => inCart.has(storeId)));
  return q.toCart(lines, urlFor, await resolveCoupons(chosen, null, db));
}

/** Runs a cart write and turns its domain errors into JSON error responses. */
async function guarded<T>(run: () => Promise<T>, status: (code: never, body: never) => unknown) {
  try {
    return await run();
  } catch (err) {
    if (err instanceof q.CartError) return status(err.status as never, { error: err.code } as never) as never;
    if (err instanceof CouponRejected) return status(422 as never, { error: "coupon_rejected", reason: err.reason } as never) as never;
    throw err;
  }
}

const errors = { 404: ErrorResponse, 409: ErrorResponse };
const couponErrors = { 404: ErrorResponse, 409: ErrorResponse, 422: CouponErrorResponse };

/** Guest and member carts. Never cached: every answer depends on the cookie. */
export const cartRoutes = new Elysia({ prefix: "/api/cart" })
  .use(rateLimitPlugin)
  .onBeforeHandle(({ set }) => {
    set.headers["cache-control"] = PRIVATE;
  })
  .get("/", async ({ request, set }) => view(await resolveCart(request.headers, set.headers, false)), { response: CartDto })
  .get("/count", async ({ request, set }) => ({ count: await q.countItems(await resolveCart(request.headers, set.headers, false)) }), {
    response: CartCount,
  })
  .post(
    "/items",
    ({ request, set, body, status }) =>
      guarded(async () => {
        const cartId = await resolveCart(request.headers, set.headers, true);
        const result = await q.addItem(cartId!, body.variantId, body.quantity);
        return { cart: await view(cartId), ...result };
      }, status),
    { rateLimit: RATE_RULES.cart, body: AddToCartBody, response: { 200: AddToCartResponse, ...errors } },
  )
  .patch(
    "/items/:variantId",
    ({ request, set, params, body, status }) =>
      guarded(async () => {
        const cartId = await resolveCart(request.headers, set.headers, false);
        if (!cartId) throw new q.CartError("not_found", 404);
        await q.setQuantity(cartId, params.variantId, body.quantity);
        return view(cartId);
      }, status),
    { rateLimit: RATE_RULES.cart, params: VariantIdParams, body: UpdateCartLineBody, response: { 200: CartDto, ...errors } },
  )
  .delete(
    "/items/:variantId",
    ({ request, set, params, status }) =>
      guarded(async () => {
        const cartId = await resolveCart(request.headers, set.headers, false);
        if (!cartId) throw new q.CartError("not_found", 404);
        await q.removeItem(cartId, params.variantId);
        return view(cartId);
      }, status),
    { params: VariantIdParams, response: { 200: CartDto, ...errors } },
  )
  .put(
    "/coupons",
    ({ request, set, body, status }) =>
      guarded(async () => {
        const cartId = await resolveCart(request.headers, set.headers, false);
        if (!cartId) throw new q.CartError("not_found", 404);
        const lines = await q.loadLines(cartId);
        if (!lines.some((l) => l.storeId === body.storeId)) throw new q.CartError("not_found", 404);
        await q.setCartCoupon(cartId, body.storeId, await checkTypedCode(body.storeId, body.code, null, db));
        return view(cartId);
      }, status),
    { rateLimit: RATE_RULES.cart, body: ApplyCouponBody, response: { 200: CartDto, ...couponErrors } },
  )
  .delete(
    "/coupons/:storeId",
    ({ request, set, params, status }) =>
      guarded(async () => {
        const cartId = await resolveCart(request.headers, set.headers, false);
        if (!cartId) throw new q.CartError("not_found", 404);
        await q.setCartCoupon(cartId, params.storeId, null);
        return view(cartId);
      }, status),
    { params: StoreIdParams, response: { 200: CartDto, ...errors } },
  )
  .post(
    "/acknowledge",
    async ({ request, set }) => {
      const cartId = await resolveCart(request.headers, set.headers, false);
      if (cartId) await q.acknowledgePrices(cartId);
      return view(cartId);
    },
    { response: CartDto },
  );
