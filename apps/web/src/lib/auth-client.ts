import { createAuthClient } from "better-auth/react";
import { adminClient, inferAdditionalFields } from "better-auth/client/plugins";

// Same origin as the site: requests go to /api/auth/*, which Next rewrites to Elysia.
export const authClient = createAuthClient({
  plugins: [inferAdditionalFields({ user: { locale: { type: "string", required: false } } }), adminClient()],
});

export const { signIn, signUp, signOut, useSession } = authClient;

/** The address a visitor just signed up or signed in with, so /verify-email can show and resend to it. */
const PENDING_EMAIL = "mh:pending-email";
export const pendingEmail = {
  set: (email: string) => sessionStorage.setItem(PENDING_EMAIL, email),
  get: () => (typeof window === "undefined" ? null : sessionStorage.getItem(PENDING_EMAIL)),
};
