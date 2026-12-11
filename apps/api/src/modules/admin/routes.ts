/** /api/admin/* (Phase 7A). Each group checks its own permission; every write is audited in its module. */
import { Elysia } from "elysia";
import {
  AdminIdParams,
  AdminMovementList,
  AdminMovementQuery,
  AdminOrderDetail,
  AdminOrderList,
  AdminOrderQuery,
  AdminPaymentList,
  AdminPaymentQuery,
  AdminProductDetail,
  AdminProductList,
  AdminProductQuery,
  AdminRefundList,
  AdminRefundQuery,
  AdminReservationList,
  AdminReservationQuery,
  AdminReturnList,
  AdminReturnQuery,
  AdminReviewList,
  AdminReviewQuery,
  AdminStoreDetail,
  AdminStoreList,
  AdminStoreQuery,
  AdminUserDetail,
  AdminUserIdParams,
  AdminUserList,
  AdminUserQuery,
  AuditList,
  AuditQuery,
  Dashboard,
  DashboardQuery,
  ErrorResponse,
  FailedJobList,
  OkResponse,
  PayoutBody,
  PayoutDto,
  PayoutList,
  PayoutQuery,
  QueueJobParams,
  QueueNameParams,
  QueueOverview,
  ReasonBody,
  ReceiveReturnBody,
  RejectReturnBody,
  RetryResult,
  RoleBody,
  RoleMatrix,
} from "@repo/contracts";
import { guarded } from "../../lib/errors";
import { authPlugin } from "../../lib/session";
import { listAudit } from "./audit";
import { dashboard } from "./dashboard";
import * as orders from "./orders";
import * as products from "./products";
import * as queues from "./queues";
import * as reviews from "./reviews";
import * as stores from "./stores";
import * as users from "./users";

const errors = { 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse };
const ok = { ok: true as const };

export const adminRoutes = new Elysia({ prefix: "/api/admin" })
  .use(authPlugin)
  // ---- Overview ----
  .guard({ permission: "orders:read:any" }, (app) =>
    app.get("/dashboard", ({ query }) => dashboard(Number(query.days ?? 30)), { query: DashboardQuery, response: { 200: Dashboard, ...errors } }),
  )
  // ---- Product review and reviews ----
  .guard({ permission: "catalog:manage" }, (app) =>
    app
      .get("/products", ({ query }) => products.list(query), { query: AdminProductQuery, response: { 200: AdminProductList, ...errors } })
      .get("/products/:id", ({ params, status }) => guarded(() => products.detail(params.id), status), {
        params: AdminIdParams,
        response: { 200: AdminProductDetail, ...errors },
      })
      .post("/products/:id/approve", ({ user, params, status }) => guarded(() => products.approve(user.id, params.id), status), {
        params: AdminIdParams,
        response: { 200: AdminProductDetail, ...errors },
      })
      .post("/products/:id/reject", ({ user, params, body, status }) => guarded(() => products.reject(user.id, params.id, body.reason), status), {
        params: AdminIdParams,
        body: ReasonBody,
        response: { 200: AdminProductDetail, ...errors },
      })
      .get("/reviews", ({ query }) => reviews.list(query), { query: AdminReviewQuery, response: { 200: AdminReviewList, ...errors } })
      .post("/reviews/:id/hide", ({ user, params, body, status }) => guarded(async () => (await reviews.setHidden(user.id, params.id, true, body.reason), ok), status), {
        params: AdminIdParams,
        body: ReasonBody,
        response: { 200: OkResponse, ...errors },
      })
      .post("/reviews/:id/unhide", ({ user, params, status }) => guarded(async () => (await reviews.setHidden(user.id, params.id, false), ok), status), {
        params: AdminIdParams,
        response: { 200: OkResponse, ...errors },
      }),
  )
  // ---- Stores ----
  .guard({ permission: "sellers:approve" }, (app) =>
    app
      .get("/stores", ({ query }) => stores.list(query), { query: AdminStoreQuery, response: { 200: AdminStoreList, ...errors } })
      .get("/stores/:id", ({ params, status }) => guarded(() => stores.detail(params.id), status), {
        params: AdminIdParams,
        response: { 200: AdminStoreDetail, ...errors },
      })
      .post("/stores/:id/suspend", ({ user, params, body, status }) => guarded(() => stores.suspend(user.id, params.id, body.reason), status), {
        params: AdminIdParams,
        body: ReasonBody,
        response: { 200: AdminStoreDetail, ...errors },
      })
      .post("/stores/:id/reinstate", ({ user, params, status }) => guarded(() => stores.reinstate(user.id, params.id), status), {
        params: AdminIdParams,
        response: { 200: AdminStoreDetail, ...errors },
      }),
  )
  // ---- Payouts ----
  .guard({ permission: "finance:manage" }, (app) =>
    app
      .get("/payouts", ({ query }) => stores.payouts(query), { query: PayoutQuery, response: { 200: PayoutList, ...errors } })
      .post("/stores/:id/payouts", ({ user, params, body, status }) => guarded(() => stores.recordPayout(user.id, params.id, body), status), {
        params: AdminIdParams,
        body: PayoutBody,
        response: { 200: PayoutDto, ...errors },
      }),
  )
  // ---- Users ----
  .guard({ permission: "users:manage" }, (app) =>
    app
      .get("/users", ({ query }) => users.list(query), { query: AdminUserQuery, response: { 200: AdminUserList, ...errors } })
      .get("/roles", () => users.roleMatrix(), { response: { 200: RoleMatrix, ...errors } })
      .get("/users/:id", ({ params, status }) => guarded(() => users.detail(params.id), status), {
        params: AdminUserIdParams,
        response: { 200: AdminUserDetail, ...errors },
      })
      .patch("/users/:id/role", ({ user, params, body, status }) => guarded(() => users.setRole(user.id, params.id, body.role), status), {
        params: AdminUserIdParams,
        body: RoleBody,
        response: { 200: AdminUserDetail, ...errors },
      })
      .post("/users/:id/ban", ({ user, params, body, status }) => guarded(() => users.ban(user.id, params.id, body.reason), status), {
        params: AdminUserIdParams,
        body: ReasonBody,
        response: { 200: AdminUserDetail, ...errors },
      })
      .post("/users/:id/unban", ({ user, params, status }) => guarded(() => users.unban(user.id, params.id), status), {
        params: AdminUserIdParams,
        response: { 200: AdminUserDetail, ...errors },
      }),
  )
  // ---- Orders, money, stock, returns, audit ----
  .guard({ permission: "orders:read:any" }, (app) =>
    app
      .get("/orders", ({ query }) => orders.listOrders(query), { query: AdminOrderQuery, response: { 200: AdminOrderList, ...errors } })
      .get("/orders/:id", ({ params, status }) => guarded(() => orders.orderDetail(params.id), status), {
        params: AdminIdParams,
        response: { 200: AdminOrderDetail, ...errors },
      })
      .get("/payments", ({ query }) => orders.listPayments(query), { query: AdminPaymentQuery, response: { 200: AdminPaymentList, ...errors } })
      .get("/refunds", ({ query }) => orders.listRefunds(query), {
        query: AdminRefundQuery,
        response: { 200: AdminRefundList, ...errors },
      })
      .get("/returns", ({ query }) => orders.listReturns(query), { query: AdminReturnQuery, response: { 200: AdminReturnList, ...errors } })
      .get("/inventory/movements", ({ query }) => orders.listMovements(query), {
        query: AdminMovementQuery,
        response: { 200: AdminMovementList, ...errors },
      })
      .get("/inventory/reservations", ({ query }) => orders.listReservations(query), {
        query: AdminReservationQuery,
        response: { 200: AdminReservationList, ...errors },
      })
      .get("/audit-logs", ({ query }) => listAudit(query), { query: AuditQuery, response: { 200: AuditList, ...errors } }),
  )
  // Acting for a store on an overdue return moves money: it needs the finance permission too
  .guard({ permission: "finance:manage" }, (app) =>
    app
      .post("/returns/:id/approve", ({ user, params, status }) => guarded(async () => (await orders.actOnReturn(user.id, params.id, { type: "approve" }), ok), status), {
        params: AdminIdParams,
        response: { 200: OkResponse, ...errors },
      })
      .post(
        "/returns/:id/reject",
        ({ user, params, body, status }) => guarded(async () => (await orders.actOnReturn(user.id, params.id, { type: "reject", reason: body.reason }), ok), status),
        { params: AdminIdParams, body: RejectReturnBody, response: { 200: OkResponse, ...errors } },
      )
      .post(
        "/returns/:id/receive",
        ({ user, params, body, status }) => guarded(async () => (await orders.actOnReturn(user.id, params.id, { type: "receive", restock: body.restock }), ok), status),
        { params: AdminIdParams, body: ReceiveReturnBody, response: { 200: OkResponse, ...errors } },
      ),
  )
  // ---- Queues ----
  .guard({ permission: "queues:manage" }, (app) =>
    app
      .get("/queues", () => queues.overview(), { response: { 200: QueueOverview, ...errors } })
      .get("/queues/:name/failed", ({ params, status }) => guarded(() => queues.failed(params.name), status), {
        params: QueueNameParams,
        response: { 200: FailedJobList, ...errors },
      })
      .post("/queues/:name/jobs/:jobId/retry", ({ user, params, status }) => guarded(() => queues.retryOne(user.id, params.name, params.jobId), status), {
        params: QueueJobParams,
        response: { 200: RetryResult, ...errors },
      })
      .post("/queues/:name/retry-failed", ({ user, params, status }) => guarded(() => queues.retryAll(user.id, params.name), status), {
        params: QueueNameParams,
        response: { 200: RetryResult, ...errors },
      }),
  );
