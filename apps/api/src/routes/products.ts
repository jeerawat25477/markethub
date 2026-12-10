import { Elysia, t } from "elysia";
import { db, schema } from "@repo/db";
import { createUploadUrl } from "../lib/storage";

export const productRoutes = new Elysia({ prefix: "/products" })
  .get("/", () => db.select().from(schema.products).limit(50))
  .post(
    "/upload-url",
    ({ body }) => {
      const key = `products/${crypto.randomUUID()}-${body.filename}`;
      return { key, url: createUploadUrl(key, body.contentType) };
    },
    { body: t.Object({ filename: t.String(), contentType: t.String() }) },
  );
