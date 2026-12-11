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
} from "@repo/contracts";
import { guarded } from "../../lib/errors";
import { authPlugin } from "../../lib/session";
import * as imports from "./imports";
import * as media from "./media";
import * as products from "./products";
import { getStore, overview, sellerContext, sellerMeta, updateStore } from "./store";

const errors = { 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse };

/** Seller Center API: the caller's own store only (store_members), `store:manage` permission. */
export const sellerRoutes = new Elysia({ prefix: "/api/seller" })
  .use(authPlugin)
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
        "/products/:id/publish",
        ({ user, params, status }) => guarded(async () => products.setStatus(await sellerContext(user.id, true), params.id, "active"), status),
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
      ),
  );
