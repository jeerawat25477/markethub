import { Elysia } from "elysia";
import {
  AddImageBody,
  CreateImportBody,
  ImportDto,
  ImportIdParams,
  ImportList,
  AdjustStockBody,
  ImageIdParams,
  PresignUploadResponse,
  ReorderImagesBody,
  SellerPresignBody,
  SetLogoBody,
  CreateProductBody,
  CreateVariantBody,
  CreatedResponse,
  ErrorResponse,
  ProductIdParams,
  SellerMetaDto,
  SellerOverviewDto,
  SellerProductDetail,
  SellerProductList,
  SellerProductListQuery,
  SellerStoreDto,
  UpdateProductBody,
  UpdateStoreBody,
  UpdateVariantBody,
  VariantIdParams,
  CouponIdParams,
  CreateCouponBody,
  SellerCouponDto,
  SellerCouponList,
  SellerOrderDetail,
  SellerOrderIdParams,
  SellerOrderList,
  SellerOrderListQuery,
  ShipOrderBody,
  UpdateCouponBody,
  CancelBody,
  ReceiveReturnBody,
  RejectReturnBody,
  ReturnIdParams,
  SellerReturnDto,
  SellerReturnList,
  SellerReturnListQuery,
  FinanceQuery,
  FinanceSummary,
  LedgerEntryList,
  ReplyBody,
  ReviewIdParams,
  SellerReviewList,
  SellerReviewListQuery,
} from "@repo/contracts";
import { db } from "@repo/db";
import { guarded } from "../../lib/errors";
import { authPlugin } from "../../lib/session";
import { RATE_RULES, rateLimitPlugin } from "../../lib/rate-limit";
import { storage } from "../../lib/services";
import * as fulfillment from "../orders/fulfillment";
import * as coupons from "./coupons";
import * as finance from "./finance";
import * as reviews from "../reviews";
import { cancelSellerOrder } from "../orders/cancel";
import * as returns from "../returns/actions";
import * as returnQueries from "../returns/queries";
import { DomainError } from "../../lib/errors";
import * as imports from "./imports";
import * as orders from "./orders";
import * as media from "./media";
import * as products from "./products";
import { getStore, overview, sellerContext, sellerMeta, updateStore } from "./store";

const urlFor = (key: string) => storage.publicUrl(key);
const errors = { 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse };

/** Seller Center API: the caller's own store only (store_members), `store:manage` permission. */
export const sellerRoutes = new Elysia({ prefix: "/api/seller" })
  .use(authPlugin)
  .use(rateLimitPlugin)
  .guard({ permission: "store:manage" }, (app) =>
    app
      // ---- Store ----
      .get("/overview", ({ user, status }) => guarded(async () => overview(await sellerContext(user.id, false)), status), {
        response: { 200: SellerOverviewDto, ...errors },
      })
      .get("/meta", ({ user, status }) => guarded(async () => (await sellerContext(user.id, false), sellerMeta()), status), {
        response: { 200: SellerMetaDto, ...errors },
      })
      .get("/store", ({ user, status }) => guarded(async () => getStore(await sellerContext(user.id, false)), status), {
        response: { 200: SellerStoreDto, ...errors },
      })
      .patch("/store", ({ user, body, status }) => guarded(async () => updateStore(await sellerContext(user.id, true), body), status), {
        body: UpdateStoreBody,
        response: { 200: SellerStoreDto, ...errors },
      })
      .post("/store/logo", ({ user, body, status }) => guarded(async () => media.setLogo(await sellerContext(user.id, true), body.key), status), {
        body: SetLogoBody,
        response: { 200: SellerStoreDto, ...errors },
      })
      // ---- Uploads ----
      .post("/uploads/presign", ({ user, body, status }) => guarded(async () => media.presign(await sellerContext(user.id, true), body), status), {
        rateLimit: RATE_RULES.upload,
        body: SellerPresignBody,
        response: { 200: PresignUploadResponse, ...errors },
      })
      // ---- Products ----
      .get(
        "/products",
        ({ user, query, status }) =>
          guarded(async () => products.listProducts(await sellerContext(user.id, false), { ...query, page: Math.floor(query.page ?? 1) }), status),
        { query: SellerProductListQuery, response: { 200: SellerProductList, ...errors } },
      )
      .post("/products", ({ user, body, status }) => guarded(async () => products.createProduct(await sellerContext(user.id, true), body), status), {
        body: CreateProductBody,
        response: { 200: CreatedResponse, ...errors },
      })
      .get("/products/:id", ({ user, params, status }) => guarded(async () => products.getProduct(await sellerContext(user.id, false), params.id), status), {
        params: ProductIdParams,
        response: { 200: SellerProductDetail, ...errors },
      })
      .patch(
        "/products/:id",
        ({ user, params, body, status }) => guarded(async () => products.updateProduct(await sellerContext(user.id, true), params.id, body), status),
        { params: ProductIdParams, body: UpdateProductBody, response: { 200: SellerProductDetail, ...errors } },
      )
      .post(
        "/products/:id/submit",
        ({ user, params, status }) => guarded(async () => products.setStatus(await sellerContext(user.id, true), params.id, "pending_review"), status),
        { params: ProductIdParams, response: { 200: SellerProductDetail, ...errors } },
      )
      .post(
        "/products/:id/unpublish",
        ({ user, params, status }) => guarded(async () => products.setStatus(await sellerContext(user.id, true), params.id, "draft"), status),
        { params: ProductIdParams, response: { 200: SellerProductDetail, ...errors } },
      )
      .delete(
        "/products/:id",
        ({ user, params, status }) => guarded(async () => products.setStatus(await sellerContext(user.id, true), params.id, "archived"), status),
        { params: ProductIdParams, response: { 200: SellerProductDetail, ...errors } },
      )
      .post(
        "/products/:id/images",
        ({ user, params, body, status }) => guarded(async () => media.addImage(await sellerContext(user.id, true), params.id, body), status),
        { params: ProductIdParams, body: AddImageBody, response: { 200: SellerProductDetail, ...errors } },
      )
      .put(
        "/products/:id/images/order",
        ({ user, params, body, status }) => guarded(async () => media.reorderImages(await sellerContext(user.id, true), params.id, body.imageIds), status),
        { params: ProductIdParams, body: ReorderImagesBody, response: { 200: SellerProductDetail, ...errors } },
      )
      .delete(
        "/products/:id/images/:imageId",
        ({ user, params, status }) => guarded(async () => media.deleteImage(await sellerContext(user.id, true), params.id, params.imageId), status),
        { params: ImageIdParams, response: { 200: SellerProductDetail, ...errors } },
      )
      // ---- CSV imports ----
      .get("/imports/template.csv", ({ set }) => {
        set.headers["content-type"] = "text/csv; charset=utf-8";
        set.headers["content-disposition"] = 'attachment; filename="markethub-products-template.csv"';
        return imports.templateCsv();
      })
      .get("/imports", ({ user, status }) => guarded(async () => imports.listImports(await sellerContext(user.id, false)), status), {
        response: { 200: ImportList, ...errors },
      })
      .post("/imports", ({ user, body, status }) => guarded(async () => imports.createImport(await sellerContext(user.id, true), body), status), {
        body: CreateImportBody,
        response: { 200: ImportDto, ...errors },
      })
      .get("/imports/:id", ({ user, params, status }) => guarded(async () => imports.getImport(await sellerContext(user.id, false), params.id), status), {
        params: ImportIdParams,
        response: { 200: ImportDto, ...errors },
      })
      .get(
        "/imports/:id/errors.csv",
        async ({ user, params, status, set }) => {
          const out = await guarded(async () => imports.errorReport(await sellerContext(user.id, false), params.id), status);
          if (typeof out === "string") {
            set.headers["content-type"] = "text/csv; charset=utf-8";
            set.headers["content-disposition"] = `attachment; filename="import-${params.id.slice(0, 8)}-errors.csv"`;
          }
          return out;
        },
        { params: ImportIdParams },
      )
      // ---- Variants and stock ----
      .post(
        "/products/:id/variants",
        ({ user, params, body, status }) => guarded(async () => products.createVariant(await sellerContext(user.id, true), params.id, body), status),
        { params: ProductIdParams, body: CreateVariantBody, response: { 200: SellerProductDetail, ...errors } },
      )
      .patch(
        "/variants/:variantId",
        ({ user, params, body, status }) => guarded(async () => products.updateVariant(await sellerContext(user.id, true), params.variantId, body), status),
        { params: VariantIdParams, body: UpdateVariantBody, response: { 200: SellerProductDetail, ...errors } },
      )
      .post(
        "/variants/:variantId/stock",
        ({ user, params, body, status }) => guarded(async () => products.adjustStock(await sellerContext(user.id, true), params.variantId, body), status),
        { params: VariantIdParams, body: AdjustStockBody, response: { 200: SellerProductDetail, ...errors } },
      )
      // ---- Orders ----
      .get(
        "/orders",
        ({ user, query, status }) =>
          guarded(async () => orders.listOrders(await sellerContext(user.id, false), { ...query, page: Math.floor(query.page ?? 1) }), status),
        { query: SellerOrderListQuery, response: { 200: SellerOrderList, ...errors } },
      )
      .get("/orders/:id", ({ user, params, status }) => guarded(async () => orders.getOrder(await sellerContext(user.id, false), params.id, urlFor), status), {
        params: SellerOrderIdParams,
        response: { 200: SellerOrderDetail, ...errors },
      })
      .post(
        "/orders/:id/pack",
        ({ user, params, status }) =>
          guarded(async () => {
            const ctx = await sellerContext(user.id, false); // a suspended store still owes its buyers (ADR-046)
            await db.transaction((tx) => fulfillment.pack(tx, ctx.storeId, { type: "user", id: user.id }, params.id));
            return orders.getOrder(ctx, params.id, urlFor);
          }, status),
        { params: SellerOrderIdParams, response: { 200: SellerOrderDetail, ...errors } },
      )
      .post(
        "/orders/:id/ship",
        ({ user, params, body, status }) =>
          guarded(async () => {
            const ctx = await sellerContext(user.id, false); // a suspended store still owes its buyers (ADR-046)
            await db.transaction((tx) => fulfillment.ship(tx, ctx.storeId, { type: "user", id: user.id }, params.id, body.carrier, body.trackingNumber));
            return orders.getOrder(ctx, params.id, urlFor);
          }, status),
        { params: SellerOrderIdParams, body: ShipOrderBody, response: { 200: SellerOrderDetail, ...errors } },
      )
      .post(
        "/orders/:id/cancel",
        ({ user, params, body, status }) =>
          guarded(async () => {
            const ctx = await sellerContext(user.id, false); // a suspended store still owes its buyers (ADR-046)
            await db.transaction((tx) =>
              cancelSellerOrder(tx, params.id, { by: "seller", storeId: ctx.storeId, actor: { type: "user", id: user.id } }, body.reason.trim()),
            );
            return orders.getOrder(ctx, params.id, urlFor);
          }, status),
        { params: SellerOrderIdParams, body: CancelBody, response: { 200: SellerOrderDetail, ...errors } },
      )
      // ---- Reviews ----
      .get(
        "/reviews",
        ({ user, query, status }) =>
          guarded(async () => {
            const ctx = await sellerContext(user.id, false);
            return reviews.listForStore(ctx.storeId, Math.floor(query.page ?? 1), query.unanswered === true);
          }, status),
        { query: SellerReviewListQuery, response: { 200: SellerReviewList, ...errors } },
      )
      .post(
        "/reviews/:id/reply",
        ({ user, params, body, status }) =>
          guarded(async () => {
            const ctx = await sellerContext(user.id, true);
            await reviews.reply(ctx.storeId, user.id, params.id, body.reply);
            return { ok: true as const };
          }, status),
        { params: ReviewIdParams, body: ReplyBody, response: { ...errors } },
      )
      // ---- Money (ledger) ----
      .get(
        "/finance/summary",
        ({ user, query, status }) => guarded(async () => finance.summary((await sellerContext(user.id, false)).storeId, query.month), status),
        { query: FinanceQuery, response: { 200: FinanceSummary, ...errors } },
      )
      .get(
        "/finance/entries",
        ({ user, query, status }) =>
          guarded(async () => finance.entries((await sellerContext(user.id, false)).storeId, query.month, Math.floor(query.page ?? 1)), status),
        { query: FinanceQuery, response: { 200: LedgerEntryList, ...errors } },
      )
      .get(
        "/finance/report.csv",
        async ({ user, query, status, set }) => {
          const out = await guarded(async () => finance.reportCsv((await sellerContext(user.id, false)).storeId, query.month), status);
          if (typeof out === "string") {
            set.headers["content-type"] = "text/csv; charset=utf-8";
            set.headers["content-disposition"] = `attachment; filename="finance-${finance.monthOf(query.month)}.csv"`;
          }
          return out;
        },
        { query: FinanceQuery },
      )
      // ---- Returns ----
      .get(
        "/returns",
        ({ user, query, status }) =>
          guarded(async () => {
            const ctx = await sellerContext(user.id, false);
            return returnQueries.listForStore(ctx.storeId, query.tab ?? "requested", Math.floor(query.page ?? 1));
          }, status),
        { query: SellerReturnListQuery, response: { 200: SellerReturnList, ...errors } },
      )
      .get(
        "/returns/:id",
        ({ user, params, status }) => guarded(async () => returnFor(await sellerContext(user.id, false), params.id), status),
        { params: ReturnIdParams, response: { 200: SellerReturnDto, ...errors } },
      )
      .post(
        "/returns/:id/approve",
        ({ user, params, status }) =>
          guarded(async () => {
            const ctx = await sellerContext(user.id, false); // a suspended store still owes its buyers (ADR-046)
            await db.transaction((tx) => returns.approveReturn(tx, ctx.storeId, { type: "user", id: user.id }, params.id));
            return returnFor(ctx, params.id);
          }, status),
        { params: ReturnIdParams, response: { 200: SellerReturnDto, ...errors } },
      )
      .post(
        "/returns/:id/reject",
        ({ user, params, body, status }) =>
          guarded(async () => {
            const ctx = await sellerContext(user.id, false); // a suspended store still owes its buyers (ADR-046)
            await db.transaction((tx) => returns.rejectReturn(tx, ctx.storeId, { type: "user", id: user.id }, params.id, body.reason));
            return returnFor(ctx, params.id);
          }, status),
        { params: ReturnIdParams, body: RejectReturnBody, response: { 200: SellerReturnDto, ...errors } },
      )
      .post(
        "/returns/:id/receive",
        ({ user, params, body, status }) =>
          guarded(async () => {
            const ctx = await sellerContext(user.id, false); // a suspended store still owes its buyers (ADR-046)
            await db.transaction((tx) => returns.receiveReturn(tx, ctx.storeId, { type: "user", id: user.id }, params.id, body.restock));
            return returnFor(ctx, params.id);
          }, status),
        { params: ReturnIdParams, body: ReceiveReturnBody, response: { 200: SellerReturnDto, ...errors } },
      )
      // ---- Coupons ----
      .get("/coupons", ({ user, status }) => guarded(async () => coupons.listCoupons(await sellerContext(user.id, false)), status), {
        response: { 200: SellerCouponList, ...errors },
      })
      .post("/coupons", ({ user, body, status }) => guarded(async () => coupons.createCoupon(await sellerContext(user.id, true), body), status), {
        body: CreateCouponBody,
        response: { 200: SellerCouponDto, ...errors },
      })
      .patch(
        "/coupons/:id",
        ({ user, params, body, status }) => guarded(async () => coupons.updateCoupon(await sellerContext(user.id, true), params.id, body), status),
        { params: CouponIdParams, body: UpdateCouponBody, response: { 200: SellerCouponDto, ...errors } },
      ),
  );

async function returnFor(ctx: { storeId: string }, id: string) {
  const r = await returnQueries.getForStore(ctx.storeId, id);
  if (!r) throw new DomainError("not_found", 404);
  return r;
}
