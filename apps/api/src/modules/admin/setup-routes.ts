/** /api/admin/* for marketplace set-up (Phase 7B). Each group checks its own permission; writes are audited in their modules. */
import { Elysia, t } from "elysia";
import {
  AdminAttribute,
  AdminAttributeList,
  AdminBanner,
  AdminBannerList,
  AdminBrand,
  AdminBrandList,
  AdminBrandQuery,
  AdminCategory,
  AdminCategoryList,
  AdminCoupon,
  AdminCouponList,
  AdminCouponQuery,
  AdminFlashDeal,
  AdminFlashDealList,
  AdminFlashDealQuery,
  AdminHome,
  AdminIdParams,
  AdminPresignBody,
  AdminShippingList,
  AdminShippingMethod,
  CreateAttributeBody,
  CreateBannerBody,
  CreateBrandBody,
  CreateCategoryBody,
  CreateFlashDealBody,
  ErrorResponse,
  FeaturedBody,
  HomeSectionsBody,
  OkResponse,
  PlatformSettings,
  PlatformSettingsBody,
  PresignUploadResponse,
  ReasonBody,
  ReportQuery,
  UpdateAttributeBody,
  UpdateBannerBody,
  UpdateBrandBody,
  UpdateCategoryBody,
  UpdateFlashDealBody,
  UpdateShippingBody,
} from "@repo/contracts";
import { guarded } from "../../lib/errors";
import { authPlugin } from "../../lib/session";
import { RATE_RULES, rateLimitPlugin } from "../../lib/rate-limit";
import * as setup from "./catalog-setup";
import * as coupons from "./coupons";
import * as deals from "./deals";
import * as home from "./home";
import * as reports from "./reports";
import * as settings from "./settings";

const errors = { 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse };
const ok = { ok: true as const };
const id = { params: AdminIdParams };

/** Sends a finished report as a download; errors pass through as JSON. */
async function download(
  run: () => Promise<{ csv: string; filename: string }>,
  status: Parameters<typeof guarded>[1],
  set: { headers: Record<string, string | number> },
) {
  const out = await guarded(run, status);
  if (out && typeof out === "object" && "csv" in out) {
    set.headers["content-type"] = "text/csv; charset=utf-8";
    set.headers["content-disposition"] = `attachment; filename="${out.filename}"`;
    set.headers["cache-control"] = "no-store";
    return out.csv;
  }
  return out;
}

export const adminSetupRoutes = new Elysia({ prefix: "/api/admin" })
  .use(authPlugin)
  .use(rateLimitPlugin)
  // ---- Catalog set-up, home page, deals and store coupons ----
  .guard({ permission: "catalog:manage" }, (app) =>
    app
      .get("/categories", () => setup.listCategories(), { response: { 200: AdminCategoryList, ...errors } })
      .post("/categories", ({ user, body, status }) => guarded(() => setup.createCategory(user.id, body), status), {
        body: CreateCategoryBody,
        response: { 200: AdminCategory, ...errors },
      })
      .patch("/categories/:id", ({ user, params, body, status }) => guarded(() => setup.updateCategory(user.id, params.id, body), status), {
        ...id,
        body: UpdateCategoryBody,
        response: { 200: AdminCategory, ...errors },
      })
      .delete("/categories/:id", ({ user, params, status }) => guarded(async () => (await setup.deleteCategory(user.id, params.id), ok), status), {
        ...id,
        response: { 200: OkResponse, ...errors },
      })
      .get("/brands", ({ query }) => setup.listBrands(query), { query: AdminBrandQuery, response: { 200: AdminBrandList, ...errors } })
      .post("/brands", ({ user, body, status }) => guarded(() => setup.createBrand(user.id, body), status), {
        body: CreateBrandBody,
        response: { 200: AdminBrand, ...errors },
      })
      .patch("/brands/:id", ({ user, params, body, status }) => guarded(() => setup.updateBrand(user.id, params.id, body), status), {
        ...id,
        body: UpdateBrandBody,
        response: { 200: AdminBrand, ...errors },
      })
      .delete("/brands/:id", ({ user, params, status }) => guarded(async () => (await setup.deleteBrand(user.id, params.id), ok), status), {
        ...id,
        response: { 200: OkResponse, ...errors },
      })
      .get("/attributes", () => setup.listAttributes(), { response: { 200: AdminAttributeList, ...errors } })
      .post("/attributes", ({ user, body, status }) => guarded(() => setup.createAttribute(user.id, body), status), {
        body: CreateAttributeBody,
        response: { 200: AdminAttribute, ...errors },
      })
      .patch("/attributes/:id", ({ user, params, body, status }) => guarded(() => setup.updateAttribute(user.id, params.id, body), status), {
        ...id,
        body: UpdateAttributeBody,
        response: { 200: AdminAttribute, ...errors },
      })
      .delete("/attributes/:id", ({ user, params, status }) => guarded(async () => (await setup.deleteAttribute(user.id, params.id), ok), status), {
        ...id,
        response: { 200: OkResponse, ...errors },
      })
      // Home page
      .get("/home", () => home.getHome(), { response: { 200: AdminHome, ...errors } })
      .put("/home/sections", ({ user, body, status }) => guarded(() => home.putSections(user.id, body), status), {
        body: HomeSectionsBody,
        response: { 200: AdminHome, ...errors },
      })
      .put("/products/:id/featured", ({ user, params, body, status }) => guarded(async () => (await home.setFeatured(user.id, params.id, body.featured), ok), status), {
        ...id,
        body: FeaturedBody,
        response: { 200: OkResponse, ...errors },
      })
      .post("/uploads/presign", ({ body, status }) => guarded(async () => home.presign(body), status), {
        rateLimit: RATE_RULES.upload,
        body: AdminPresignBody,
        response: { 200: PresignUploadResponse, ...errors },
      })
      .get("/banners", () => home.listBanners(), { response: { 200: AdminBannerList, ...errors } })
      .post("/banners", ({ user, body, status }) => guarded(() => home.createBanner(user.id, body), status), {
        body: CreateBannerBody,
        response: { 200: AdminBanner, ...errors },
      })
      .patch("/banners/:id", ({ user, params, body, status }) => guarded(() => home.updateBanner(user.id, params.id, body), status), {
        ...id,
        body: UpdateBannerBody,
        response: { 200: AdminBanner, ...errors },
      })
      .delete("/banners/:id", ({ user, params, status }) => guarded(async () => (await home.deleteBanner(user.id, params.id), ok), status), {
        ...id,
        response: { 200: OkResponse, ...errors },
      })
      // Flash deals
      .get("/flash-deals", ({ query }) => deals.list(query), { query: AdminFlashDealQuery, response: { 200: AdminFlashDealList, ...errors } })
      .post("/flash-deals", ({ user, body, status }) => guarded(() => deals.create(user.id, body), status), {
        body: CreateFlashDealBody,
        response: { 200: AdminFlashDeal, ...errors },
      })
      .patch("/flash-deals/:id", ({ user, params, body, status }) => guarded(() => deals.update(user.id, params.id, body), status), {
        ...id,
        body: UpdateFlashDealBody,
        response: { 200: AdminFlashDeal, ...errors },
      })
      .delete("/flash-deals/:id", ({ user, params, status }) => guarded(async () => (await deals.remove(user.id, params.id), ok), status), {
        ...id,
        response: { 200: OkResponse, ...errors },
      })
      .post("/flash-deals/:id/end", ({ user, params, status }) => guarded(() => deals.end(user.id, params.id), status), {
        ...id,
        response: { 200: AdminFlashDeal, ...errors },
      })
      // Store coupons
      .get("/coupons", ({ query }) => coupons.list(query), { query: AdminCouponQuery, response: { 200: AdminCouponList, ...errors } })
      .post("/coupons/:id/disable", ({ user, params, body, status }) => guarded(() => coupons.disable(user.id, params.id, body.reason), status), {
        ...id,
        body: ReasonBody,
        response: { 200: AdminCoupon, ...errors },
      }),
  )
  // ---- Fee, shipping and money reports ----
  .guard({ permission: "finance:manage" }, (app) =>
    app
      .get("/settings", () => settings.get(), { response: { 200: PlatformSettings, ...errors } })
      .put("/settings", ({ user, body, status }) => guarded(() => settings.put(user.id, body.commissionBps), status), {
        body: PlatformSettingsBody,
        response: { 200: PlatformSettings, ...errors },
      })
      .get("/shipping-methods", () => settings.shipping(), { response: { 200: AdminShippingList, ...errors } })
      .patch("/shipping-methods/:id", ({ user, params, body, status }) => guarded(() => settings.updateShipping(user.id, params.id, body), status), {
        ...id,
        body: UpdateShippingBody,
        response: { 200: AdminShippingMethod, ...errors },
      })
      .get(
        "/reports/finance/:kind",
        ({ user, params, query, status, set }) => download(() => reports.exportCsv(user.id, params.kind, query.from, query.to), status, set),
        { params: t.Object({ kind: t.Union([t.Literal("payments"), t.Literal("refunds"), t.Literal("store-balances")]) }), query: ReportQuery },
      ),
  )
  // ---- Order, stock and audit reports ----
  .guard({ permission: "orders:read:any" }, (app) =>
    app.get(
      "/reports/:kind",
      ({ user, params, query, status, set }) => download(() => reports.exportCsv(user.id, params.kind, query.from, query.to), status, set),
      { params: t.Object({ kind: t.Union([t.Literal("orders"), t.Literal("inventory-movements"), t.Literal("audit")]) }), query: ReportQuery },
    ),
  );
