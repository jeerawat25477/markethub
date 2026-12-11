import type { PresignUploadResponse } from "@repo/contracts";
import { apiSend } from "./client-api";

/** `banner` is an admin upload (Phase 7B); the rest are a seller's. */
export type UploadPurpose = "product_image" | "store_logo" | "import_csv" | "banner";

/** CSV files from Windows often arrive as application/vnd.ms-excel or with no type. */
const csvType = (file: File) => (file.type === "application/vnd.ms-excel" || file.type === "text/plain" ? file.type : "text/csv");

/**
 * Presign → PUT the file straight to storage → return its key, which the caller then
 * hands to the API (which checks it again). Returns the API's error code on failure.
 */
export async function uploadFile(purpose: UploadPurpose, file: File): Promise<{ key: string } | { error: string }> {
  const contentType = purpose === "import_csv" ? csvType(file) : file.type;
  const presigned = await apiSend<PresignUploadResponse>("POST", purpose === "banner" ? "/api/admin/uploads/presign" : "/api/seller/uploads/presign", {
    ...(purpose === "banner" ? {} : { purpose }),
    filename: file.name,
    contentType,
    size: file.size,
  });
  if (presigned.error) return { error: presigned.error.code ?? "upload_failed" };
  try {
    const res = await fetch(presigned.data.url, { method: "PUT", headers: { "content-type": contentType }, body: file });
    if (!res.ok) return { error: "upload_failed" };
  } catch {
    return { error: "upload_failed" };
  }
  return { key: presigned.data.key };
}
