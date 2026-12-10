import { Elysia } from "elysia";
import { CartCount, ErrorResponse, VariantIdParams, WishlistDto, WishlistIds } from "@repo/contracts";
import { storage } from "../../lib/services";
import { authPlugin } from "../../lib/session";
import { CartError, countItems, findCartId } from "../cart/queries";
import * as q from "./queries";

const urlFor = (key: string) => storage.publicUrl(key);

async function guarded<T>(run: () => Promise<T>, status: (code: 404 | 409, body: { error: string }) => unknown) {
  try {
    return await run();
  } catch (err) {
    if (err instanceof CartError) return status(err.status, { error: err.code }) as never;
    throw err;
  }
}

const errors = { 401: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse };

/** Wishlist of the signed-in user (guests are sent to sign in by the web). */
export const wishlistRoutes = new Elysia({ prefix: "/api/wishlist" })
  .use(authPlugin)
  .guard({ auth: true }, (app) =>
    app
      .get("/", async ({ user }) => ({ items: await q.listItems(user.id, urlFor) }), { response: { 200: WishlistDto, 401: ErrorResponse } })
      .get("/ids", async ({ user }) => ({ variantIds: await q.variantIds(user.id) }), { response: { 200: WishlistIds, 401: ErrorResponse } })
      .put(
        "/items/:variantId",
        ({ user, params, status }) =>
          guarded(async () => {
            await q.addVariant(user.id, params.variantId);
            return { variantIds: await q.variantIds(user.id) };
          }, status),
        { params: VariantIdParams, response: { 200: WishlistIds, ...errors } },
      )
      .delete(
        "/items/:variantId",
        async ({ user, params }) => {
          await q.removeVariant(user.id, params.variantId);
          return { variantIds: await q.variantIds(user.id) };
        },
        { params: VariantIdParams, response: { 200: WishlistIds, 401: ErrorResponse } },
      )
      .post(
        "/items/:variantId/move-to-cart",
        ({ user, params, status }) =>
          guarded(async () => {
            await q.moveToCart(user.id, params.variantId);
            return { count: await countItems(await findCartId({ userId: user.id })) };
          }, status),
        { params: VariantIdParams, response: { 200: CartCount, ...errors } },
      ),
  );
