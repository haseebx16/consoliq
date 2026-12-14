"use server";

import { z } from "zod";
import { db } from "@/db";
import { memberships, organizations } from "@/db/schema";
import { auth } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { runAction, UserError, type ActionResult } from "@/lib/action";

const setupSchema = z
  .object({
    orgName: z.string().trim().min(2, "Group name is required"),
    name: z.string().trim().min(2, "Your name is required"),
    email: z.email("Enter a valid email").transform((e) => e.toLowerCase()),
    password: z.string().min(10, "Password must be at least 10 characters"),
    confirmPassword: z.string().min(1, "Confirm your password"),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

let setupCache: { value: boolean; at: number; dbKey: string } | null = null;

function dbKey() {
  // Bust the cache when DATABASE_URL / DIRECT_URL change (e.g. new Supabase project).
  return process.env.DIRECT_URL || process.env.DATABASE_URL || "";
}

export async function isSetupComplete() {
  const key = dbKey();
  if (setupCache && setupCache.dbKey === key && Date.now() - setupCache.at < 60_000) {
    return setupCache.value;
  }
  try {
    const query = db.select({ id: organizations.id }).from(organizations).limit(1);
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("isSetupComplete timed out waiting for the database")), 12_000),
    );
    const [org] = await Promise.race([query, timeout]);
    setupCache = { value: Boolean(org), at: Date.now(), dbKey: key };
    return setupCache.value;
  } catch (err) {
    const cause = err && typeof err === "object" && "cause" in err ? (err as { cause?: unknown }).cause : undefined;
    console.error("isSetupComplete failed", cause ?? err);
    // Empty / unreachable DB → send people to setup, not login.
    if (setupCache && setupCache.dbKey === key) return setupCache.value;
    return false;
  }
}

export async function completeSetup(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    if (await isSetupComplete()) throw new UserError("Setup has already been completed.");
    const input = setupSchema.parse(Object.fromEntries(formData));

    const { user } = await auth.api.signUpEmail({
      body: { name: input.name, email: input.email, password: input.password },
    });

    await db.transaction(async (tx) => {
      const [org] = await tx
        .insert(organizations)
        .values({ name: input.orgName, presentationCurrency: "USD" })
        .returning();
      await tx.insert(memberships).values({ orgId: org.id, userId: user.id, role: "admin" });
      await writeAudit(
        { id: user.id, email: user.email, role: "admin", orgId: org.id },
        { action: "organization.created", targetType: "organization", targetId: org.id, details: { name: org.name } },
        tx,
      );
    });
    setupCache = { value: true, at: Date.now(), dbKey: dbKey() };
  });
}
