"use server";

import { z } from "zod";
import { db } from "@/db";
import { memberships, organizations } from "@/db/schema";
import { auth } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { runAction, UserError, type ActionResult } from "@/lib/action";

const setupSchema = z.object({
  orgName: z.string().trim().min(2, "Group name is required"),
  name: z.string().trim().min(2, "Your name is required"),
  email: z.email("Enter a valid email").transform((e) => e.toLowerCase()),
  password: z.string().min(10, "Password must be at least 10 characters"),
});

let setupCache: { value: boolean; at: number } | null = null;

export async function isSetupComplete() {
  if (setupCache && Date.now() - setupCache.at < 60_000) return setupCache.value;
  try {
    const [org] = await db.select({ id: organizations.id }).from(organizations).limit(1);
    setupCache = { value: Boolean(org), at: Date.now() };
    return setupCache.value;
  } catch {
    // Don't block login if the pooler is briefly saturated.
    return setupCache?.value ?? true;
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
      const [org] = await tx.insert(organizations).values({ name: input.orgName }).returning();
      await tx.insert(memberships).values({ orgId: org.id, userId: user.id, role: "admin" });
      await writeAudit(
        { id: user.id, email: user.email, role: "admin", orgId: org.id },
        { action: "organization.created", targetType: "organization", targetId: org.id, details: { name: org.name } },
        tx,
      );
    });
  });
}
