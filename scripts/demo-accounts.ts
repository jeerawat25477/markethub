/**
 * `bun run demo:accounts`: three verified accounts for showing the site (dev only).
 *  - demo-customer@markethub.test  shopper
 *  - demo-seller@markethub.test    owner of the seeded store "siam-style" (สยามสไตล์)
 *  - demo-admin@markethub.test     admin
 * Password: DEMO_PASSWORD in .env (see .env.example). Safe to re-run: existing accounts are
 * kept and only their role, verification and store are put back. Needs the API running
 * (`docker compose --profile app up -d --wait`) and the sample catalog (`bun run db:seed`).
 * Accounts are made through Better Auth's sign-up, so passwords are hashed as usual.
 */
import postgres from "postgres";
import { setUserRole } from "../apps/api/src/ops/user-role";

const password = process.env.DEMO_PASSWORD;
if (!password || password.length < 8) {
  console.error("Set DEMO_PASSWORD (8+ characters) in .env first; see .env.example");
  process.exit(1);
}
if (process.env.NODE_ENV === "production") {
  console.error("demo:accounts is for development only");
  process.exit(1);
}
const api = process.env.API_INTERNAL_URL ?? "http://localhost:4000";
const origin = process.env.APP_URL ?? "http://localhost:3000";
const databaseUrl = process.env.DATABASE_URL!;
const STORE = "siam-style";

const ACCOUNTS = [
  { email: "demo-customer@markethub.test", name: "ลูกค้า เดโม", role: "customer" },
  { email: "demo-seller@markethub.test", name: "ผู้ขาย สยามสไตล์", role: "seller" },
  { email: "demo-admin@markethub.test", name: "แอดมิน เดโม", role: "admin" },
] as const;

const sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });
try {
  const [store] = await sql<{ id: string }[]>`select id from stores where slug = ${STORE}`;
  if (!store) throw new Error(`store "${STORE}" not found: run bun run db:seed first`);

  for (const a of ACCOUNTS) {
    const [existing] = await sql<{ id: string }[]>`select id from "user" where lower(email) = ${a.email}`;
    if (!existing) {
      const res = await fetch(`${api}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify({ email: a.email, password, name: a.name }),
      });
      if (!res.ok) throw new Error(`sign-up ${a.email}: ${res.status} ${await res.text()}`);
    }
    await sql`update "user" set email_verified = true, updated_at = now() where lower(email) = ${a.email}`;
    await setUserRole(databaseUrl, a.email, a.role, "scripts/demo-accounts");
    if (a.role === "seller") {
      const [u] = await sql<{ id: string }[]>`select id from "user" where lower(email) = ${a.email}`;
      await sql`insert into store_members (store_id, user_id, role) values (${store.id}, ${u!.id}, 'owner')
        on conflict (user_id) do update set store_id = excluded.store_id, role = 'owner'`;
    }
    console.log(`${existing ? "kept   " : "created"} ${a.email} (${a.role}${a.role === "seller" ? `, owner of ${STORE}` : ""})`);
  }
  console.log("Sign in at", origin, "with the password in DEMO_PASSWORD");
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
