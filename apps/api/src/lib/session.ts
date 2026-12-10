import { Elysia } from "elysia";
import { auth } from "./auth";

/**
 * Mounts Better Auth at /api/auth/* and adds the `auth` macro:
 * routes declared with `{ auth: true }` get `user` and `session`, others get 401.
 */
export const authPlugin = new Elysia({ name: "better-auth" }).mount(auth.handler).macro({
  auth: {
    async resolve({ status, request: { headers } }) {
      const result = await auth.api.getSession({ headers });
      if (!result) return status(401, { error: "unauthorized" });
      return { user: result.user, session: result.session };
    },
  },
});
