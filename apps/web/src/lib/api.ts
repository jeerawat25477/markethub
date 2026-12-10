import "server-only";

/** Base URL for calling Elysia from server code. Browsers use same-origin /api instead. */
export const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? "http://localhost:4000";
