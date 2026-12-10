import { Type as T, type Static } from "@sinclair/typebox";

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"] as const;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const PresignUploadBody = T.Object({
  filename: T.String({ minLength: 1, maxLength: 200 }),
  contentType: T.Union(ALLOWED_IMAGE_TYPES.map((t) => T.Literal(t))),
  size: T.Integer({ minimum: 1, maximum: MAX_UPLOAD_BYTES }),
});
export type PresignUploadBody = Static<typeof PresignUploadBody>;

export const PresignUploadResponse = T.Object({
  key: T.String(),
  url: T.String(),
  method: T.Literal("PUT"),
  expiresIn: T.Integer(),
});
export type PresignUploadResponse = Static<typeof PresignUploadResponse>;
