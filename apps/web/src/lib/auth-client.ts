import { createAuthClient } from "better-auth/react";

// Same origin as the site: requests go to /api/auth/*, which Next rewrites to Elysia.
export const authClient = createAuthClient();

export const { signIn, signUp, signOut, useSession } = authClient;
