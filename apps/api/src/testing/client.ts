import { db, schema } from "@repo/db";
import { desc, sql } from "drizzle-orm";
import { app } from "../app";

/**
 * In-process HTTP client for integration tests: keeps cookies like a browser and
 * sends its own client IP, so Better Auth's per-IP rate limits don't leak between tests.
 * Import only from tests that run under `bun run test:integration`.
 */
export const ORIGIN = "http://localhost:3000";
export const PASSWORD = "Integration-pass-1";

let ipCounter = 10;
const nextIp = () => `198.51.${100 + Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

export class Client {
  cookies = new Map<string, string>();
  constructor(readonly ip = nextIp()) {}

  get cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  async request(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    const headers: Record<string, string> = { origin: ORIGIN, "x-forwarded-for": this.ip, ...extra };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (this.cookies.size) headers.cookie = this.cookieHeader;
    const res = await app.handle(new Request(`${ORIGIN}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const [name, ...rest] = pair!.split("=");
      const value = rest.join("=");
      if (/max-age=0/i.test(line) || value === "") this.cookies.delete(name!);
      else this.cookies.set(name!, value);
    }
    const text = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, body: json as any, headers: res.headers, text };
  }
}

export const uniqueEmail = (tag: string) => `it-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.test`;

/** The newest auth link queued for this address, read from the outbox like the worker would. */
export async function linkFor(email: string, kind: "verify-email" | "reset-password") {
  const rows = await db
    .select({ payload: schema.outboxEvents.payload })
    .from(schema.outboxEvents)
    .where(sql`${schema.outboxEvents.payload}->>'to' = ${email}`)
    .orderBy(desc(schema.outboxEvents.createdAt));
  const pattern = kind === "verify-email" ? /https?:\/\/\S+\/api\/auth\/verify-email\?\S+/ : /https?:\/\/\S+\/api\/auth\/reset-password\/\S+/;
  for (const { payload } of rows) {
    const match = (payload as { text: string }).text.match(pattern);
    if (match) return new URL(match[0]);
  }
  throw new Error(`no ${kind} link for ${email}`);
}

export async function signUp(client: Client, email: string, locale?: "th" | "en") {
  return client.request("POST", "/api/auth/sign-up/email", { email, password: PASSWORD, name: "Integration User", ...(locale && { locale }) });
}

/** Signed-up, verified and signed-in client (the emailed link signs in). Pass a client to keep its cookies. */
export async function verifiedClient(tag: string, client = new Client()) {
  const email = uniqueEmail(tag);
  await signUp(client, email);
  const link = await linkFor(email, "verify-email");
  await client.request("GET", link.pathname + link.search);
  return { client, email };
}
