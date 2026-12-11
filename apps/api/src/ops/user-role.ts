/**
 * Sets a user's role and writes an audit log entry; how the first admin is made.
 * Dev: `bun run user:role <email> <role>` · production: `bun dist/ops/user-role.js <email> <role>`
 * in the api container. A seller still needs a store: apply at /sell instead.
 */
import postgres from "postgres";

const ROLES = ["customer", "seller", "admin"];

export async function setUserRole(databaseUrl: string, email: string, role: string, via: string) {
  const sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  try {
    return await sql.begin(async (tx) => {
      const [user] = await tx<{ id: string; role: string | null }[]>`select id, role from "user" where lower(email) = lower(${email}) for update`;
      if (!user) throw new Error(`no user with email ${email}`);
      await tx`update "user" set role = ${role}, updated_at = now() where id = ${user.id}`;
      await tx`insert into audit_logs (actor_type, action, entity, entity_id, data)
        values ('system', 'user.set_role', 'user', ${user.id}, ${tx.json({ from: user.role, to: role, via })})`;
      return { from: user.role ?? "customer", to: role };
    });
  } finally {
    await sql.end();
  }
}

if (import.meta.main) {
  const [email, role] = process.argv.slice(2);
  if (!email || !role || !ROLES.includes(role)) {
    console.error("usage: user-role <email> <customer|seller|admin>");
    process.exit(1);
  }
  try {
    const { from, to } = await setUserRole(process.env.DATABASE_URL ?? "", email, role, "ops/user-role");
    console.log(`${email}: ${from} → ${to}`);
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 1;
  }
}
