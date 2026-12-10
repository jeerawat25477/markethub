import { Elysia } from "elysia";
import { can, type Permission } from "@repo/auth";
import { auth } from "./auth";

/** Responses that depend on who is signed in must never be stored by a shared cache. */
const PRIVATE = "private, no-store";

/**
 * Mounts Better Auth at /api/auth/* and adds two macros:
 * - `{ auth: true }`: needs a session (401 otherwise) and gets `user` and `session`.
 * - `{ permission: "store:manage" }`: also needs the permission (403 otherwise).
 */
export const authPlugin = new Elysia({ name: "better-auth" }).mount(auth.handler).macro({
  auth: {
    async resolve({ status, set, request: { headers } }) {
      set.headers["cache-control"] = PRIVATE;
      const result = await auth.api.getSession({ headers });
      if (!result) return status(401, { error: "unauthorized" });
      return { user: result.user, session: result.session };
    },
  },
  permission: (permission: Permission) => ({
    async resolve({ status, set, request: { headers } }) {
      set.headers["cache-control"] = PRIVATE;
      const result = await auth.api.getSession({ headers });
      if (!result) return status(401, { error: "unauthorized" });
      if (!can(result.user, permission)) return status(403, { error: "forbidden" });
      return { user: result.user, session: result.session };
    },
  }),
});
