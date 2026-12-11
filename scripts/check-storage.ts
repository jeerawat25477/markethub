/**
 * `bun run storage:check`: proves object storage works the way the site uses it, with the
 * current env (RustFS in dev, Cloudflare R2 in production; ADR-059). Checks, in order:
 *  1. server credentials: write, read and delete a private object
 *  2. CORS: the browser's preflight for a presigned PUT from APP_URL is allowed
 *  3. presigned upload: a PUT with the browser's Origin succeeds
 *  4. public URL: the uploaded object under public/ is readable at STORAGE_PUBLIC_URL
 *  5. privacy: an object outside public/ is not readable without a signature
 * Cleans up after itself. Exits 1 on the first failure, with what to fix.
 */
import { AuthEnv, parseEnv, StorageEnv, T } from "@repo/config";
import { createStorage } from "@repo/storage";

const env = parseEnv(T.Composite([StorageEnv, T.Pick(AuthEnv, ["APP_URL"])]));
const storage = createStorage(env);
const origin = new URL(env.APP_URL).origin;
const id = crypto.randomUUID();
const privateKey = `.storage-check/${id}.txt`;
const publicKey = `public/.storage-check/${id}.png`;
// 1×1 PNG, the kind of file the site uploads
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

let failed = false;
async function step(name: string, run: () => Promise<string | void>, fix: string) {
  try {
    const note = await run();
    console.log(`✓ ${name}${note ? ` (${note})` : ""}`);
  } catch (err) {
    failed = true;
    console.error(`✗ ${name}: ${(err as Error).message}\n  → ${fix}`);
    throw err;
  }
}

console.log(`storage ${new URL(env.STORAGE_ENDPOINT).host} · bucket ${env.STORAGE_BUCKET} · site ${origin}`);
try {
  await step(
    "server can write, read and delete",
    async () => {
      await storage.write(privateKey, "ok", "text/plain");
      const text = new TextDecoder().decode(await storage.read(privateKey));
      if (text !== "ok") throw new Error(`read back "${text}"`);
    },
    "check STORAGE_ENDPOINT, STORAGE_BUCKET and the access key (R2: an API token with Object Read & Write on this bucket)",
  );

  const uploadUrl = storage.presignUpload(publicKey, "image/png", 120);
  await step(
    "CORS allows the site's presigned PUT",
    async () => {
      const res = await fetch(uploadUrl, {
        method: "OPTIONS",
        headers: { Origin: origin, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type" },
      });
      const allowed = res.headers.get("access-control-allow-origin");
      if (!res.ok || (allowed !== origin && allowed !== "*")) throw new Error(`preflight ${res.status}, allow-origin ${allowed ?? "missing"}`);
      return `allow-origin ${allowed}`;
    },
    `add a CORS rule on the bucket: origin ${origin}, methods GET PUT HEAD, headers * (bun run storage:init, or the R2 dashboard)`,
  );

  await step(
    "presigned upload from the browser's origin",
    async () => {
      const res = await fetch(uploadUrl, { method: "PUT", body: PNG, headers: { "Content-Type": "image/png", Origin: origin } });
      if (!res.ok) throw new Error(`PUT ${res.status} ${await res.text()}`);
    },
    "STORAGE_PUBLIC_ENDPOINT (or STORAGE_ENDPOINT for R2) must be an address the browser reaches; the clock must be right for signatures",
  );

  await step(
    "public URL serves objects under public/",
    async () => {
      const url = storage.publicUrl(publicKey);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`GET ${url} → ${res.status}`);
      const body = Buffer.from(await res.arrayBuffer());
      if (!body.equals(PNG)) throw new Error("served bytes differ from the upload");
      return url.replace(id, "…");
    },
    "STORAGE_PUBLIC_URL must point at the bucket's public address (R2: a custom domain or the r2.dev URL; dev: <endpoint>/<bucket>)",
  );

  await step(
    "objects outside public/ stay private",
    async () => {
      const guess = `${env.STORAGE_PUBLIC_URL.replace(/\/+$/, "")}/${privateKey}`;
      const res = await fetch(guess);
      if (res.ok) throw new Error(`${guess} is readable without a signature`);
      return `${res.status}`;
    },
    "only public/* may be public: remove any wider public-read rule on the bucket",
  );
} catch {
  // reported by step()
} finally {
  await Promise.allSettled([storage.delete(privateKey), storage.delete(publicKey)]);
}
if (failed) process.exit(1);
console.log("storage is ready");
