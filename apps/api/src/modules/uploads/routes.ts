import { Elysia } from "elysia";
import { PresignUploadBody, PresignUploadResponse } from "@repo/contracts";
import { buildObjectKey } from "@repo/storage";
import { authPlugin } from "../../lib/session";
import { RATE_RULES, rateLimitPlugin } from "../../lib/rate-limit";
import { storage } from "../../lib/services";

const EXPIRES_IN = 300;

export const uploadRoutes = new Elysia({ prefix: "/api/uploads" }).use(authPlugin)
  .use(rateLimitPlugin).post(
  "/presign",
  ({ body, user }) => {
    const key = buildObjectKey(`uploads/${user.id}`, body.filename);
    return {
      key,
      url: storage.presignUpload(key, body.contentType, EXPIRES_IN),
      method: "PUT" as const,
      expiresIn: EXPIRES_IN,
    };
  },
  { auth: true, rateLimit: RATE_RULES.upload, body: PresignUploadBody, response: { 200: PresignUploadResponse } },
);
