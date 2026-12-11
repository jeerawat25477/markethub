/**
 * `bun run user:role <email> <customer|seller|admin>`: sets a user's role in the dev
 * database (e.g. the first admin, who then approves stores at /admin/seller-applications).
 * Writes an audit log entry. A seller still needs a store: apply at /sell instead.
 */
import postgres from "postgres";

const ROLES = ["customer", "seller", "admin"];
const [email, role] = process.argv.slice(2);
if (!email || !role || !ROLES.includes(role)) {
  console.error("usage: bun run user:role <email> <customer|seller|admin>");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL ?? "", { max: 1, onnotice: () => {} });
try {
  await sql.begin(async (tx) => {
    const [user] = await tx<{ id: string; role: string | null }[]>`select id, role from "user" where lower(email) = lower(${email}) for update`;
    if (!user) throw new Error(`no user with email ${email}`);
    await tx`update "user" set role = ${role}, updated_at = now() where id = ${user.id}`;
    await tx`insert into audit_logs (actor_type, action, entity, entity_id, data)
      values ('system', 'user.set_role', 'user', ${user.id}, ${tx.json({ from: user.role, to: role, via: "scripts/user-role.ts" })})`;
    console.log(`${email}: ${user.role ?? "customer"} → ${role}`);
  });
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
