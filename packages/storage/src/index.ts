import { S3Client } from "bun";
import type { Static } from "@repo/config";
import type { StorageEnv } from "@repo/config";

type Env = Static<typeof StorageEnv>;

/**
 * S3-compatible storage. RustFS in development, Cloudflare R2 in production:
 * only the env differs, so stick to plain S3 object operations here.
 */
export function createStorage(env: Env) {
  const base = {
    accessKeyId: env.STORAGE_ACCESS_KEY_ID,
    secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
    bucket: env.STORAGE_BUCKET,
    region: env.STORAGE_REGION,
  };
  const client = new S3Client({ ...base, endpoint: env.STORAGE_ENDPOINT });
  // Signed URLs embed the host, so sign with the address the browser can reach.
  const signer = env.STORAGE_PUBLIC_ENDPOINT
    ? new S3Client({ ...base, endpoint: env.STORAGE_PUBLIC_ENDPOINT })
    : client;

  return {
    client,
    presignUpload(key: string, contentType: string, expiresIn = 300) {
      return signer.presign(key, { method: "PUT", expiresIn, type: contentType });
    },
    presignDownload(key: string, expiresIn = 3600) {
      return signer.presign(key, { method: "GET", expiresIn });
    },
    /** Browser URL for a key under public/ (served without signing). */
    publicUrl(key: string) {
      return publicUrl(env.STORAGE_PUBLIC_URL, key);
    },
    write: (key: string, data: string | Uint8Array, contentType: string) =>
      client.write(key, data, { type: contentType }),
    exists: (key: string) => client.exists(key),
    /** Size and content type of a stored object (throws when it does not exist). */
    async stat(key: string) {
      const s = await client.stat(key);
      return { size: s.size, type: s.type };
    },
    /** The whole object as bytes (small files: images, CSV imports). */
    read: async (key: string) => new Uint8Array(await client.file(key).arrayBuffer()),
    delete: (key: string) => client.delete(key),
    /** Round-trips a tiny object to prove credentials and bucket work. */
    async ping() {
      const key = `.healthcheck/${crypto.randomUUID()}`;
      await client.write(key, "ok");
      await client.delete(key);
    },
  };
}

export type Storage = ReturnType<typeof createStorage>;

export const PUBLIC_PREFIX = "public/";

export function publicUrl(base: string, key: string): string {
  if (!key.startsWith(PUBLIC_PREFIX)) throw new Error(`Only keys under "${PUBLIC_PREFIX}" have a public URL: ${key}`);
  return `${base.replace(/\/+$/, "")}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

/** `products/2026/12/<uuid>-red-shirt.jpg`: unique, URL-safe, grouped by month. */
export function buildObjectKey(prefix: string, filename: string, now = new Date()): string {
  const dot = filename.lastIndexOf(".");
  const ext = dot > 0 ? filename.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  const stem = (dot > 0 ? filename.slice(0, dot) : filename)
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const name = [crypto.randomUUID(), stem].filter(Boolean).join("-");
  return `${prefix}/${yyyy}/${mm}/${name}${ext ? `.${ext}` : ""}`;
}
