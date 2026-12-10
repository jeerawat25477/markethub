import { S3Client } from "bun";
import { env } from "../env";

// Cloudflare R2 is S3-compatible, so Bun's built-in S3 client works directly.
export const storage = new S3Client({
  accessKeyId: env.r2.accessKeyId,
  secretAccessKey: env.r2.secretAccessKey,
  bucket: env.r2.bucket,
  endpoint: `https://${env.r2.accountId}.r2.cloudflarestorage.com`,
});

/** Pre-signed URL the browser can PUT a file to directly. */
export const createUploadUrl = (key: string, contentType: string) =>
  storage.presign(key, { method: "PUT", expiresIn: 60 * 5, type: contentType });
