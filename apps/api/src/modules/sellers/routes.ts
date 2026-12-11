import { Elysia } from "elysia";
import {
  AdminApplicationList,
  AdminApplicationQuery,
  ApplicationIdParams,
  ApproveApplicationResponse,
  ErrorResponse,
  MyApplicationResponse,
  OkResponse,
  RejectApplicationBody,
  SellerApplicationBody,
  SellerApplicationDto,
} from "@repo/contracts";
import { DomainError, guarded } from "../../lib/errors";
import { authPlugin } from "../../lib/session";
import * as q from "./queries";

const errors = { 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse };

/** Asking to open a store (any signed-in, verified user). */
export const applicationRoutes = new Elysia({ prefix: "/api/seller-applications" })
  .use(authPlugin)
  .guard({ auth: true }, (app) =>
    app
      .get("/mine", ({ user }) => q.myApplication(user.id), { response: { 200: MyApplicationResponse, ...errors } })
      .post(
        "/",
        ({ user, body, status }) =>
          guarded(async () => {
            if (!user.emailVerified) throw new DomainError("email_not_verified", 403);
            return q.apply(user.id, body);
          }, status),
        { body: SellerApplicationBody, response: { 200: SellerApplicationDto, ...errors } },
      ),
  );

/** Admin review of store requests (ADR: minimal admin page until Phase 7). */
export const adminApplicationRoutes = new Elysia({ prefix: "/api/admin/seller-applications" })
  .use(authPlugin)
  .guard({ permission: "sellers:approve" }, (app) =>
    app
      .get("/", ({ query }) => q.listApplications(query.status, Math.floor(query.page ?? 1)), {
        query: AdminApplicationQuery,
        response: { 200: AdminApplicationList, ...errors },
      })
      .post("/:id/approve", ({ user, params, status }) => guarded(() => q.approve(user.id, params.id), status), {
        params: ApplicationIdParams,
        response: { 200: ApproveApplicationResponse, ...errors },
      })
      .post("/:id/reject", ({ user, params, body, status }) => guarded(async () => {
            await q.reject(user.id, params.id, body.reason);
            return { ok: true as const };
          }, status), {
        params: ApplicationIdParams,
        body: RejectApplicationBody,
        response: { 200: OkResponse, ...errors },
      }),
  );
