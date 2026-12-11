import { Elysia } from "elysia";
import { assertPayload, CatalogImportJob, SIGNATURE_HEADER, verifyWebhookSignature } from "@repo/queue";
import { env } from "../../env";
import { DomainError } from "../../lib/errors";
import { db } from "@repo/db";
import { autoDeliver } from "../orders/fulfillment";
import { releaseDue } from "../ledger/release";
import { runImport } from "../seller/imports";

/**
 * Jobs the worker asks the API to run, so business writes stay in the API (ADR-034).
 * Signed like the payment webhook, with INTERNAL_JOB_SECRET; nothing here is public.
 */
const signed = (request: Request, raw: string) => verifyWebhookSignature(env.INTERNAL_JOB_SECRET, raw, request.headers.get(SIGNATURE_HEADER));

export const internalRoutes = new Elysia({ prefix: "/api/internal/jobs" })
  .post(
    "/auto-deliver",
    async ({ request, body, status }) => {
      if (!signed(request, typeof body === "string" ? body : "")) return status(401, { error: "bad_signature" });
      return { delivered: await db.transaction((tx) => autoDeliver(tx)) };
    },
    { parse: "text" },
  )
  .post(
    "/ledger-release",
    async ({ request, body, status }) => {
      if (!signed(request, typeof body === "string" ? body : "")) return status(401, { error: "bad_signature" });
      return { released: await releaseDue() };
    },
    { parse: "text" },
  )
  .post(
  "/catalog-import",
  async ({ request, body, status }) => {
    const raw = typeof body === "string" ? body : "";
    if (!verifyWebhookSignature(env.INTERNAL_JOB_SECRET, raw, request.headers.get(SIGNATURE_HEADER))) return status(401, { error: "bad_signature" });
    let job: CatalogImportJob;
    try {
      job = assertPayload(CatalogImportJob, JSON.parse(raw));
    } catch {
      return status(422, { error: "bad_body" });
    }
    try {
      return await runImport(job.importId);
    } catch (err) {
      if (err instanceof DomainError) return status(err.status as 404, { error: err.code });
      throw err;
    }
  },
  { parse: "text" },
);
