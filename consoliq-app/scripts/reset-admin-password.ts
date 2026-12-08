/**
 * Reset password for every org admin to a known temporary value.
 * Usage: npx tsx scripts/reset-admin-password.ts [optionalNewPassword]
 */
import { config } from "dotenv";
config({ path: ".env.local" });

const NEW_PASSWORD = process.argv[2] ?? "ConsoliqAdmin!99";

async function main() {
  if (NEW_PASSWORD.length < 10) {
    console.error("Password must be at least 10 characters");
    process.exit(1);
  }

  const { eq, and } = await import("drizzle-orm");
  const { hashPassword } = await import("better-auth/crypto");
  const { db } = await import("../src/db");
  const { account, memberships, user } = await import("../src/db/schema");

  const admins = await db
    .select({ id: user.id, email: user.email, name: user.name })
    .from(user)
    .innerJoin(memberships, eq(memberships.userId, user.id))
    .where(and(eq(memberships.role, "admin"), eq(memberships.active, true)));

  if (admins.length === 0) {
    console.error("No active admin users found.");
    process.exit(1);
  }

  const hashed = await hashPassword(NEW_PASSWORD);

  for (const admin of admins) {
    const updated = await db
      .update(account)
      .set({ password: hashed, updatedAt: new Date() })
      .where(and(eq(account.userId, admin.id), eq(account.providerId, "credential")))
      .returning({ id: account.id });

    if (updated.length === 0) {
      console.error(`No credential account for ${admin.email}`);
      continue;
    }
    console.log(`Reset password for admin: ${admin.email}`);
  }

  console.log(`Temporary password: ${NEW_PASSWORD}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
