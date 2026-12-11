/**
 * Creates the bucket and its CORS rule (browser uploads via presigned PUT) and makes
 * public/* readable. Safe to re-run. Works on RustFS (dev) and Cloudflare R2: on R2 the
 * bucket usually exists already (made in the dashboard) and public reads come from the
 * bucket's public domain, not a policy, so that step is skipped (docs/deploy.md).
 * Check the result with `bun run storage:check`.
 */
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  PutBucketPolicyCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { AuthEnv, parseEnv, StorageEnv, T } from "@repo/config";

const env = parseEnv(T.Composite([StorageEnv, T.Pick(AuthEnv, ["APP_URL"])]));

const s3 = new S3Client({
  endpoint: env.STORAGE_ENDPOINT,
  region: env.STORAGE_REGION === "auto" ? "us-east-1" : env.STORAGE_REGION,
  forcePathStyle: true,
  credentials: { accessKeyId: env.STORAGE_ACCESS_KEY_ID, secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY },
});

const Bucket = env.STORAGE_BUCKET;
const isR2 = new URL(env.STORAGE_ENDPOINT).hostname.endsWith(".r2.cloudflarestorage.com");

try {
  await s3.send(new HeadBucketCommand({ Bucket }));
  console.log(`bucket "${Bucket}" already exists`);
} catch {
  await s3.send(new CreateBucketCommand({ Bucket }));
  console.log(`bucket "${Bucket}" created`);
}

await s3.send(
  new PutBucketCorsCommand({
    Bucket,
    CORSConfiguration: {
      CORSRules: [
        {
          AllowedOrigins: [env.APP_URL],
          AllowedMethods: ["GET", "PUT", "HEAD"],
          AllowedHeaders: ["*"],
          ExposeHeaders: ["ETag"],
          MaxAgeSeconds: 3600,
        },
      ],
    },
  }),
);
console.log(`CORS set for ${env.APP_URL}`);

// Anyone may read objects under public/ (product images, banners); everything else stays private.
if (isR2) {
  console.log("R2: no bucket policy; serve public/* through the bucket's public domain (STORAGE_PUBLIC_URL)");
  process.exit(0);
}
await s3.send(
  new PutBucketPolicyCommand({
    Bucket,
    Policy: JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Principal: { AWS: ["*"] },
          Action: ["s3:GetObject"],
          Resource: [`arn:aws:s3:::${Bucket}/public/*`],
        },
      ],
    }),
  }),
);
console.log("public read enabled for public/*");
