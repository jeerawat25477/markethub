import { Elysia } from "elysia";
import {
  CreateReviewBody,
  ErrorResponse,
  ProductSlugParams,
  ReviewableList,
  ReviewIdParams,
  ReviewList,
  ReviewListQuery,
  UpdateReviewBody,
} from "@repo/contracts";
import { db } from "@repo/db";
import { guarded } from "../../lib/errors";
import { storage } from "../../lib/services";
import { authPlugin } from "../../lib/session";
import { RATE_RULES, rateLimitPlugin } from "../../lib/rate-limit";
import * as reviews from ".";

const urlFor = (key: string) => storage.publicUrl(key);
const errors = { 401: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse };

/** Public reviews of a product (short cache), and the buyer's own reviews. */
export const reviewRoutes = new Elysia()
  .get(
    "/api/catalog/products/:slug/reviews",
    async ({ params, query, status, set }) => {
      const list = await reviews.listForProduct(params.slug, Math.floor(query.page ?? 1), query.rating ? Math.floor(query.rating) : undefined);
      if (!list) return status(404, { error: "not_found" });
      set.headers["cache-control"] = "public, max-age=60";
      return list;
    },
    { params: ProductSlugParams, query: ReviewListQuery, response: { 200: ReviewList, 404: ErrorResponse } },
  )
  .use(authPlugin)
  .use(rateLimitPlugin)
  .guard({ auth: true }, (app) =>
    app
      .get("/api/account/reviews", ({ user }) => reviews.reviewable(user.id, urlFor), { response: { 200: ReviewableList, 401: ErrorResponse } })
      .post(
        "/api/reviews",
        ({ user, body, status }) =>
          guarded(async () => {
            await db.transaction((tx) => reviews.createReview(tx, user.id, body));
            return reviews.reviewable(user.id, urlFor);
          }, status),
        { rateLimit: RATE_RULES.feedback, body: CreateReviewBody, response: { 200: ReviewableList, ...errors } },
      )
      .patch(
        "/api/reviews/:id",
        ({ user, params, body, status }) =>
          guarded(async () => {
            await db.transaction((tx) => reviews.updateReview(tx, user.id, params.id, body));
            return reviews.reviewable(user.id, urlFor);
          }, status),
        { rateLimit: RATE_RULES.feedback, params: ReviewIdParams, body: UpdateReviewBody, response: { 200: ReviewableList, ...errors } },
      ),
  );
