import { Worker } from "bullmq";
import { eq } from "drizzle-orm";
import sharp, { type Metadata } from "sharp";
import { db, schema } from "@repo/db";
import { assertPayload, MediaDeleteJob, MediaProcessJob, QUEUES, redisConnection } from "@repo/queue";
import { createStorage } from "@repo/storage";
import { env } from "../env";

const storage = createStorage(env);
export const THUMB_SIZE = 400;

/** `…/abc-shirt.jpg` → `…/abc-shirt.thumb.webp` (same folder, so the same public prefix). */
export const thumbKeyFor = (key: string) => `${key.replace(/\.[a-z0-9]+$/i, "")}.thumb.webp`;

/**
 * Reads an uploaded image, records its size and writes a WebP thumbnail (fits in 400×400).
 * This only fills in technical file data on media_assets, so it runs in the worker (ADR-033).
 * A file sharp cannot read marks the asset `failed` (no retry: the file will not change).
 */
export async function processMedia({ mediaAssetId }: MediaProcessJob) {
  const [asset] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, mediaAssetId));
  if (!asset) return { skipped: "deleted" };
  if (asset.status === "ready" && asset.thumbKey) return { skipped: "done" };
  const bytes = await storage.read(asset.storageKey); // storage errors throw → BullMQ retries
  let meta: Metadata;
  let thumb: Buffer;
  try {
    meta = await sharp(bytes).metadata();
    thumb = await sharp(bytes).rotate().resize(THUMB_SIZE, THUMB_SIZE, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  } catch (err) {
    await db.update(schema.mediaAssets).set({ status: "failed" }).where(eq(schema.mediaAssets.id, mediaAssetId));
    return { failed: String(err) };
  }
  const thumbKey = thumbKeyFor(asset.storageKey);
  await storage.write(thumbKey, thumb, "image/webp");
  const updated = await db
    .update(schema.mediaAssets)
    .set({ status: "ready", width: meta.width ?? null, height: meta.height ?? null, thumbKey })
    .where(eq(schema.mediaAssets.id, mediaAssetId))
    .returning({ id: schema.mediaAssets.id });
  // Deleted while we worked: do not leave the thumbnail behind
  if (!updated.length) await storage.delete(thumbKey);
  return { width: meta.width, height: meta.height, thumbKey, thumbBytes: thumb.byteLength };
}

export async function deleteMedia({ keys }: MediaDeleteJob) {
  for (const key of keys) await storage.delete(key);
  return { deleted: keys.length };
}

export function startMediaWorker() {
  const worker = new Worker(
    QUEUES.media,
    (job) => (job.name === "delete" ? deleteMedia(assertPayload(MediaDeleteJob, job.data)) : processMedia(assertPayload(MediaProcessJob, job.data))),
    { connection: redisConnection(env.REDIS_URL), concurrency: 2 },
  );
  worker.on("completed", (job, out) => console.log(`[media] ${job.name} ${JSON.stringify(out)}`));
  worker.on("failed", (job, err) => console.error(`[media] ${job?.name} failed job=${job?.id} attempt=${job?.attemptsMade}`, err.message));
  return worker;
}
