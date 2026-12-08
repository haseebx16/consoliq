/**
 * Ensures a known E2E admin exists so browser tests can sign in.
 * Email: e2e-admin@consoliq.test  Password: ConsoliqE2E!99
 */
import { config } from "dotenv";
config({ path: ".env.local" });

const EMAIL = "e2e-admin@consoliq.test";
const PASSWORD = "ConsoliqE2E!99";
const NAME = "E2E Admin";

async function main() {
  // Dynamic imports so DATABASE_URL is loaded before the db client starts.
  const postgres = (await import("postgres")).default;
  const { eq } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const { memberships, organizations, user } = await import("../src/db/schema");
  const { auth } = await import("../src/lib/auth");

  // Prefer pooler URL via plain postgres for org lookup if drizzle fails
  const sql = postgres(process.env.DATABASE_URL!);
  const [orgRow] = await sql<{ id: string; name: string }[]>`select id, name from organizations limit 1`;
  await sql.end();
  if (!orgRow) {
    console.error("No organization. Complete /setup first.");
    process.exit(1);
  }

  const [existing] = await db.select().from(user).where(eq(user.email, EMAIL)).limit(1);
  if (!existing) {
    const { user: created } = await auth.api.signUpEmail({
      body: { email: EMAIL, password: PASSWORD, name: NAME },
    });
    await db.insert(memberships).values({
      orgId: orgRow.id,
      userId: created.id,
      role: "admin",
      active: true,
    });
    console.log("Created", EMAIL, "as admin in", orgRow.name);
  } else {
    const [m] = await db.select().from(memberships).where(eq(memberships.userId, existing.id)).limit(1);
    if (!m) {
      await db.insert(memberships).values({
        orgId: orgRow.id,
        userId: existing.id,
        role: "admin",
        active: true,
      });
      console.log("Linked existing", EMAIL, "as admin");
    } else {
      console.log("E2E admin already present — password may not match if created earlier");
    }
  }

  console.log(JSON.stringify({ email: EMAIL, password: PASSWORD, org: orgRow.name }));
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
