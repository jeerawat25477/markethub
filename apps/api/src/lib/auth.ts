import { createAuth } from "@repo/auth";
import { db, schema } from "@repo/db";
import { env } from "../env";
import { renderAuthEmail } from "../modules/auth/emails";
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
});
