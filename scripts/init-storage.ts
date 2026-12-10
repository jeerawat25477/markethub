/**
 * Creates the dev bucket and its CORS rule (browser uploads via presigned PUT).
 * Safe to re-run. In production the R2 bucket and CORS are set in the Cloudflare dashboard.
 */
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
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
