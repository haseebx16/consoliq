"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { entities, memberships, session, user, userEntityAccess } from "@/db/schema";
import { auth } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { runAction, UserError, type ActionResult } from "@/lib/action";
import { requireAction } from "@/lib/session";

const roleSchema = z.enum(["admin", "controller", "reviewer", "preparer", "viewer"]);

const createUserSchema = z.object({
  name: z.string().trim().min(2, "Name is required"),
  email: z.email("Enter a valid email").transform((e) => e.toLowerCase()),
  password: z.string().min(10, "Temporary password must be at least 10 characters"),
  role: roleSchema,
});

async function validEntityIds(orgId: string, ids: string[]) {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: entities.id })
    .from(entities)
    .where(and(eq(entities.orgId, orgId), inArray(entities.id, ids)));
  return rows.map((r) => r.id);
}

export async function createUser(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("users.manage");
    const input = createUserSchema.parse({
      name: formData.get("name"),
      email: formData.get("email"),
      password: formData.get("password"),
      role: formData.get("role"),
    });
    const entityIds = await validEntityIds(current.orgId, formData.getAll("entityIds").map(String));
    if (input.role === "preparer" && entityIds.length === 0) {
      throw new UserError("Assign at least one entity to a preparer.");
    }

    const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, input.email));
    if (existing) throw new UserError("A user with this email already exists.");

    const { user: created } = await auth.api.signUpEmail({
      body: { name: input.name, email: input.email, password: input.password },
    });

    await db.transaction(async (tx) => {
      await tx.insert(memberships).values({ orgId: current.orgId, userId: created.id, role: input.role });
      if (input.role === "preparer") {
        await tx.insert(userEntityAccess).values(entityIds.map((entityId) => ({ userId: created.id, entityId })));
      }
      await writeAudit(
        current,
        {
          action: "user.created",
          targetType: "user",
          targetId: created.id,
          details: { email: input.email, role: input.role, entityIds },
        },
        tx,
      );
    });
    revalidatePath("/users");
  }, "User created");
}

const updateAccessSchema = z.object({ userId: z.string().min(1), role: roleSchema });

export async function updateUserAccess(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("users.manage");
    const input = updateAccessSchema.parse({ userId: formData.get("userId"), role: formData.get("role") });
    const entityIds = await validEntityIds(current.orgId, formData.getAll("entityIds").map(String));

    const [membership] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.userId, input.userId), eq(memberships.orgId, current.orgId)));
    if (!membership) throw new UserError("User not found.");
    if (input.userId === current.id && input.role !== "admin") {
      throw new UserError("You cannot remove your own admin role.");
    }
    if (input.role === "preparer" && entityIds.length === 0) {
      throw new UserError("Assign at least one entity to a preparer.");
    }

    await db.transaction(async (tx) => {
      await tx.update(memberships).set({ role: input.role }).where(eq(memberships.id, membership.id));
      await tx.delete(userEntityAccess).where(eq(userEntityAccess.userId, input.userId));
      if (input.role === "preparer") {
        await tx.insert(userEntityAccess).values(entityIds.map((entityId) => ({ userId: input.userId, entityId })));
      }
      // Force re-login so the new permissions apply immediately.
      await tx.delete(session).where(eq(session.userId, input.userId));
      await writeAudit(
        current,
        {
          action: "user.access_changed",
          targetType: "user",
          targetId: input.userId,
          details: { fromRole: membership.role, toRole: input.role, entityIds },
        },
        tx,
      );
    });
    revalidatePath("/users");
  }, "Access updated");
}

export async function setUserActive(userId: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("users.manage");
    if (userId === current.id) throw new UserError("You cannot deactivate yourself.");
    const [membership] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.userId, userId), eq(memberships.orgId, current.orgId)));
    if (!membership) throw new UserError("User not found.");

    await db.transaction(async (tx) => {
      await tx.update(memberships).set({ active }).where(eq(memberships.id, membership.id));
      if (!active) await tx.delete(session).where(eq(session.userId, userId));
      await writeAudit(
        current,
        { action: active ? "user.activated" : "user.deactivated", targetType: "user", targetId: userId },
        tx,
      );
    });
    revalidatePath("/users");
  });
}
