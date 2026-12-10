import { Elysia } from "elysia";
import { toLocale, roleOf } from "@repo/auth";
import {
  AddressDto,
  AddressIdParams,
  AddressInput,
  AddressList,
  CreateAddressBody,
  ErrorResponse,
  MeResponse,
  UpdateProfileBody,
} from "@repo/contracts";
import { auth } from "../../lib/auth";
import { authPlugin } from "../../lib/session";
import * as q from "./queries";

type SessionUser = { id: string; name: string; email: string; emailVerified: boolean; role?: string | null; locale?: unknown; createdAt: Date };

const toMe = (user: SessionUser, profile: Awaited<ReturnType<typeof q.getProfile>>) => ({
  user: {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    role: roleOf(user),
    locale: toLocale(user.locale),
    createdAt: new Date(user.createdAt).toISOString(),
  },
  profile,
});

/** Runs an address write and turns its domain errors into JSON error responses. */
async function guarded<T>(run: () => Promise<T>, status: (code: 404 | 409 | 422, body: { error: string }) => unknown) {
  try {
    return await run();
  } catch (err) {
    if (err instanceof q.AddressError) return status(err.status, { error: err.code }) as never;
    throw err;
  }
}

const errors = { 401: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse };

/** The signed-in user's own account. Every query is scoped to the session's user id. */
export const accountRoutes = new Elysia({ prefix: "/api/account" })
  .use(authPlugin)
  .guard({ auth: true }, (app) =>
    app
      .get("/me", async ({ user }) => toMe(user, await q.getProfile(user.id)), {
        response: { 200: MeResponse, 401: ErrorResponse },
      })
      .patch(
        "/profile",
        async ({ user, body, request }) => {
          let current: SessionUser = user;
          if (body.name !== undefined || body.locale !== undefined) {
            // Name and locale live on Better Auth's user row; let it write them.
            await auth.api.updateUser({
              headers: request.headers,
              body: { ...(body.name !== undefined && { name: body.name.trim() }), ...(body.locale && { locale: body.locale }) },
            });
            current = { ...user, ...(body.name !== undefined && { name: body.name.trim() }), ...(body.locale && { locale: body.locale }) };
          }
          await q.upsertProfile(user.id, { phone: body.phone, marketingOptIn: body.marketingOptIn });
          return toMe(current, await q.getProfile(user.id));
        },
        { body: UpdateProfileBody, response: { 200: MeResponse, 401: ErrorResponse } },
      )
      .get("/addresses", ({ user }) => q.listAddresses(user.id), { response: { 200: AddressList, 401: ErrorResponse } })
      .post("/addresses", ({ user, body, status }) => guarded(() => q.createAddress(user.id, body).then((a) => status(201, a)), status), {
        body: CreateAddressBody,
        response: { 201: AddressDto, ...errors },
      })
      .patch("/addresses/:id", ({ user, params, body, status }) => guarded(() => q.updateAddress(user.id, params.id, body), status), {
        params: AddressIdParams,
        body: AddressInput,
        response: { 200: AddressDto, ...errors },
      })
      .post("/addresses/:id/default", ({ user, params, status }) => guarded(() => q.setDefaultAddress(user.id, params.id), status), {
        params: AddressIdParams,
        response: { 200: AddressList, ...errors },
      })
      .delete("/addresses/:id", ({ user, params, status }) => guarded(() => q.deleteAddress(user.id, params.id), status), {
        params: AddressIdParams,
        response: { 200: AddressList, ...errors },
      }),
  );
