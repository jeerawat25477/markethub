import { describe, expect, test } from "bun:test";
import type { AddressDto, GeoArea, MeResponse } from "@repo/contracts";

/**
 * Auth and account flows against the API in-process. Runs only through
 * `bun run test:integration` (fresh, seeded <db>_test database); `bun test` skips it.
 */
const enabled = process.env.INTEGRATION_DB === "1";
const mods = enabled
  ? { ...(await import("../../app")), ...(await import("@repo/db")), ...(await import("drizzle-orm")), ...(await import("elysia")), ...(await import("../../lib/session")) }
  : null;

const ORIGIN = "http://localhost:3000";
const SILOM: Pick<GeoArea, "subdistrictId" | "postalCode"> = { subdistrictId: 100402, postalCode: "10500" };
let ipCounter = 10;
/** Each test client gets its own IP so Better Auth's per-IP rate limits don't leak between tests. */
const nextIp = () => `198.51.100.${ipCounter++}`;

class Client {
  cookies = new Map<string, string>();
  constructor(readonly ip = nextIp()) {}

  async request(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    const headers: Record<string, string> = { origin: ORIGIN, "x-forwarded-for": this.ip, ...extra };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (this.cookies.size) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await mods!.app.handle(new Request(`${ORIGIN}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const [name, value] = pair!.split("=");
      if (/max-age=0/i.test(line) || value === "") this.cookies.delete(name!);
      else this.cookies.set(name!, value!);
    }
    const text = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, body: json as any, headers: res.headers };
  }
}

const uniqueEmail = (tag: string) => `it-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.test`;
const PASSWORD = "Integration-pass-1";

/** The newest auth link queued for this address, read from the outbox like the worker would. */
async function linkFor(email: string, kind: "verify-email" | "reset-password") {
  const { db, schema, sql, desc } = mods!;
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

async function signUp(client: Client, email: string, locale?: "th" | "en") {
  return client.request("POST", "/api/auth/sign-up/email", { email, password: PASSWORD, name: "Integration User", ...(locale && { locale }) });
}

/** Signed-up, verified and signed-in client. */
async function verifiedClient(tag: string) {
  const client = new Client();
  const email = uniqueEmail(tag);
  await signUp(client, email);
  const link = await linkFor(email, "verify-email");
  await client.request("GET", link.pathname + link.search);
  return { client, email };
}

describe.skipIf(!enabled)("auth (Better Auth through Elysia)", () => {
  test("the database session runs in UTC", async () => {
    const [row] = (await mods!.db.execute(mods!.sql`select current_setting('TimeZone') as tz`)) as unknown as { tz: string }[];
    expect(row!.tz).toBe("UTC");
  });

  test("sign-up queues a localized verification email and blocks sign-in until verified", async () => {
    const client = new Client();
    const email = uniqueEmail("verify");
    const res = await signUp(client, email, "en");
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe("customer");
    expect(res.body.user.locale).toBe("en");

    const { db, schema, sql } = mods!;
    const [event] = await db
      .select({ type: schema.outboxEvents.type, payload: schema.outboxEvents.payload })
      .from(schema.outboxEvents)
      .where(sql`${schema.outboxEvents.payload}->>'to' = ${email}`);
    expect(event!.type).toBe("email.send");
    expect((event!.payload as { subject: string }).subject).toBe("Verify your email for MarketHub");

    const signIn = await client.request("POST", "/api/auth/sign-in/email", { email, password: PASSWORD });
    expect(signIn.status).toBe(403);
    expect(signIn.body.code).toBe("EMAIL_NOT_VERIFIED");
  });

  test("an unknown locale falls back to Thai", async () => {
    const res = await new Client().request("POST", "/api/auth/sign-up/email", { email: uniqueEmail("locale"), password: PASSWORD, name: "X", locale: "fr" });
    expect(res.body.user.locale).toBe("th");
  });

  test("the emailed link verifies the address and signs the user in", async () => {
    const { client, email } = await verifiedClient("link");
    const me = await client.request("GET", "/api/account/me");
    expect(me.status).toBe(200);
    expect((me.body as MeResponse).user.email).toBe(email);
    expect(me.body.user.emailVerified).toBe(true);
    expect(me.headers.get("cache-control")).toBe("private, no-store");
  });

  test("resetting the password signs out every session and the old password stops working", async () => {
    const { client, email } = await verifiedClient("reset");
    const other = new Client();
    expect((await other.request("POST", "/api/auth/request-password-reset", { email, redirectTo: "/reset-password" })).status).toBe(200);
    const link = await linkFor(email, "reset-password");
    // The emailed link redirects to the site with ?token=…
    const landing = await other.request("GET", link.pathname + link.search);
    const token = new URL(landing.headers.get("location")!, ORIGIN).searchParams.get("token");
    expect(token).toBeTruthy();
    expect((await other.request("POST", "/api/auth/reset-password", { token, newPassword: "Brand-new-pass-2" })).status).toBe(200);

    expect((await client.request("GET", "/api/account/me")).status).toBe(401);
    expect((await other.request("POST", "/api/auth/sign-in/email", { email, password: PASSWORD })).status).toBe(401);
    expect((await other.request("POST", "/api/auth/sign-in/email", { email, password: "Brand-new-pass-2" })).status).toBe(200);
  });

  test("sign-in is rate limited per client IP", async () => {
    const attacker = new Client();
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      statuses.push((await attacker.request("POST", "/api/auth/sign-in/email", { email: "nobody@example.test", password: "wrong-password" })).status);
    }
    expect(statuses).toEqual([401, 401, 401, 429]);
    // Another address is not affected
    expect((await new Client().request("POST", "/api/auth/sign-in/email", { email: "nobody@example.test", password: "wrong-password" })).status).toBe(401);
  });

  test("banned users cannot sign in", async () => {
    const { email } = await verifiedClient("ban");
    const { db, schema, eq } = mods!;
    await db.update(schema.user).set({ banned: true, banReason: "test" }).where(eq(schema.user.email, email));
    const res = await new Client().request("POST", "/api/auth/sign-in/email", { email, password: PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("BANNED_USER");
  });

  test("the permission macro answers 401 without a session and 403 without the permission", async () => {
    const { Elysia, authPlugin } = mods!;
    const adminOnly = new Elysia().use(authPlugin).get("/api/test/admin", () => ({ ok: true }), { permission: "users:manage" });
    const { client } = await verifiedClient("perm");
    const call = (c: Client) =>
      adminOnly.handle(new Request(`${ORIGIN}/api/test/admin`, { headers: { cookie: [...c.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } }));
    expect((await call(new Client())).status).toBe(401);
    expect((await call(client)).status).toBe(403);
    const { db, schema, eq } = mods!;
    const me = await client.request("GET", "/api/account/me");
    await db.update(schema.user).set({ role: "admin" }).where(eq(schema.user.id, me.body.user.id));
    expect((await call(client)).status).toBe(200);
  });
});

describe.skipIf(!enabled)("account API", () => {
  const address = (overrides: Record<string, unknown> = {}) => ({
    recipientName: "สมชาย ใจดี",
    phone: "0812345678",
    line1: "99/1 ถนนสีลม",
    ...SILOM,
    ...overrides,
  });

  test("geo search finds subdistricts by Thai name and by postal code", async () => {
    const byName = await new Client().request("GET", `/api/geo/search?q=${encodeURIComponent("สีลม บางรัก")}`);
    expect(byName.status).toBe(200);
    expect((byName.body as GeoArea[])[0]).toMatchObject({ subdistrictId: 100402, postalCode: "10500", district: { en: "Bang Rak" } });
    const byPostal = (await new Client().request("GET", "/api/geo/search?q=50200")).body as GeoArea[];
    expect(byPostal.length).toBeGreaterThan(0);
    expect(byPostal.every((a) => a.postalCode === "50200")).toBe(true);
  });

  test("profile updates name, phone and locale", async () => {
    const { client } = await verifiedClient("profile");
    const res = await client.request("PATCH", "/api/account/profile", { name: "  New Name ", phone: "0899999999", locale: "en", marketingOptIn: true });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ user: { name: "New Name", locale: "en" }, profile: { phone: "0899999999", marketingOptIn: true } });
    expect((await client.request("PATCH", "/api/account/profile", { phone: "12345" })).status).toBe(422);
  });

  test("the first address becomes the default and only one default exists", async () => {
    const { client } = await verifiedClient("addr");
    const first = await client.request("POST", "/api/account/addresses", address());
    expect(first.status).toBe(201);
    expect((first.body as AddressDto).isDefault).toBe(true);
    expect(first.body.area.subdistrict.th).toBe("สีลม");

    const second = await client.request("POST", "/api/account/addresses", address({ label: "ที่ทำงาน", isDefault: true }));
    const list = (await client.request("GET", "/api/account/addresses")).body as AddressDto[];
    expect(list.map((a) => [a.id, a.isDefault])).toEqual([
      [second.body.id, true],
      [first.body.id, false],
    ]);

    const afterSet = (await client.request("POST", `/api/account/addresses/${first.body.id}/default`)).body as AddressDto[];
    expect(afterSet.filter((a) => a.isDefault).map((a) => a.id)).toEqual([first.body.id]);

    // Deleting the default hands it to the remaining address
    const afterDelete = (await client.request("DELETE", `/api/account/addresses/${first.body.id}`)).body as AddressDto[];
    expect(afterDelete.map((a) => [a.id, a.isDefault])).toEqual([[second.body.id, true]]);
  });

  test("rejects a postal code that does not belong to the subdistrict", async () => {
    const { client } = await verifiedClient("postal");
    const res = await client.request("POST", "/api/account/addresses", address({ postalCode: "10501" }));
    expect(res.status).toBe(422);
    expect(res.body.error).toBe("postal_code_mismatch");
    expect((await client.request("POST", "/api/account/addresses", address({ subdistrictId: 999999 }))).body.error).toBe("unknown_subdistrict");
  });

  test("stops at 10 addresses, even when requests arrive together", async () => {
    const { client } = await verifiedClient("limit");
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => client.request("POST", "/api/account/addresses", address({ line1: `บ้านเลขที่ ${i}` }))));
    expect(results.filter((r) => r.status === 201)).toHaveLength(10);
    expect(results.filter((r) => r.status === 409).every((r) => r.body.error === "address_limit")).toBe(true);
    const list = (await client.request("GET", "/api/account/addresses")).body as AddressDto[];
    expect(list).toHaveLength(10);
    expect(list.filter((a) => a.isDefault)).toHaveLength(1);
  });

  test("another user's address is not found, and anonymous requests are refused", async () => {
    const { client: owner } = await verifiedClient("owner");
    const { client: stranger } = await verifiedClient("stranger");
    const created = await owner.request("POST", "/api/account/addresses", address());
    for (const [method, path, body] of [
      ["PATCH", `/api/account/addresses/${created.body.id}`, address()],
      ["DELETE", `/api/account/addresses/${created.body.id}`, undefined],
      ["POST", `/api/account/addresses/${created.body.id}/default`, undefined],
    ] as const) {
      expect((await stranger.request(method, path, body)).status).toBe(404);
    }
    expect(((await stranger.request("GET", "/api/account/addresses")).body as AddressDto[]).length).toBe(0);
    expect((await new Client().request("GET", "/api/account/addresses")).status).toBe(401);
  });
});
