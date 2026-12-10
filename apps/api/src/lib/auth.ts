import { createAuth } from "@repo/auth";
import { db, schema } from "@repo/db";
import { env } from "../env";
import { renderAuthEmail } from "../modules/auth/emails";
import { mergeGuestCart } from "../modules/cart/queries";
import { CART_COOKIE, guestTokenFrom, hashGuestToken } from "../modules/cart/token";
import { enqueueOutbox } from "./outbox";

// The Better Auth CLI reads this file (`auth` export) to generate packages/db/src/schema/auth.ts.
export const auth = createAuth({
  db,
  schema,
  env,
  // Queued through the outbox, so a slow SMTP server never delays sign-up.
  sendMail: async (mail) => {
    await enqueueOutbox("email.send", renderAuthEmail(mail));
  },
  // A guest cart joins the member's cart on sign-in; the guest cookie is then dropped.
  onSessionCreated: async ({ userId, cookieHeader, clearCookie }) => {
    const token = guestTokenFrom(cookieHeader);
    if (!token) return;
    await mergeGuestCart(userId, hashGuestToken(token));
    clearCookie(CART_COOKIE);
  },
});
