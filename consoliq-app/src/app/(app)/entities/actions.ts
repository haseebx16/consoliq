"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { entities, organizations } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { runAction, UserError, type ActionResult } from "@/lib/action";
import { wouldCreateCycle } from "@/lib/group";
import { requireAction } from "@/lib/session";

export async function updateOrganization(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("structure.manage");
    const orgName = z.string().trim().min(2, "Group name is required").parse(formData.get("orgName"));
    const presentationCurrency = z
      .string()
      .trim()
      .length(3, "Currency must be a 3-letter code")
      .transform((c) => c.toUpperCase())
      .parse(formData.get("presentationCurrency"));

    await db.transaction(async (tx) => {
      await tx
        .update(organizations)
        .set({ name: orgName, presentationCurrency })
        .where(eq(organizations.id, current.orgId));
      await writeAudit(
        current,
        {
          action: "organization.updated",
          targetType: "organization",
          targetId: current.orgId,
          details: { name: orgName, presentationCurrency },
        },
        tx,
      );
    });
    revalidatePath("/entities");
    revalidatePath("/dashboard");
  }, "Group settings saved");
}

const entitySchema = z.object({
  id: z.uuid().optional(),
  code: z
    .string()
    .trim()
    .min(1, "Code is required")
    .max(20)
    .transform((c) => c.toUpperCase()),
  name: z.string().trim().min(2, "Name is required"),
  country: z
    .string()
    .trim()
    .length(2, "Country must be a 2-letter code")
    .transform((c) => c.toUpperCase()),
  functionalCurrency: z
    .string()
    .trim()
    .length(3, "Currency must be a 3-letter code")
    .transform((c) => c.toUpperCase()),
  parentId: z
    .string()
    .optional()
    .transform((v) => (v ? v : null)),
  ownershipPct: z.coerce
    .number()
    .gt(0, "Ownership must be above 0%")
    .max(100, "Ownership cannot exceed 100%"),
  method: z.enum(["full", "proportional", "equity"]),
  acquisitionEquity: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v.replace(/,/g, "") : null))
    .refine((v) => v === null || /^-?\d+(\.\d{1,2})?$/.test(v), "Equity at acquisition must be a number"),
});

export async function saveEntity(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("structure.manage");
    const input = entitySchema.parse(Object.fromEntries(formData));

    const all = await db.select().from(entities).where(eq(entities.orgId, current.orgId));

    if (!input.parentId) {
      const existingRoot = all.find((e) => e.parentId === null && e.id !== input.id);
      if (existingRoot) {
        throw new UserError(`${existingRoot.code} is already the group parent. Choose a parent entity.`);
      }
    } else {
      if (!all.some((e) => e.id === input.parentId)) throw new UserError("Parent entity not found.");
      if (input.id && wouldCreateCycle(all, input.id, input.parentId)) {
        throw new UserError("An entity cannot be owned by itself or one of its subsidiaries.");
      }
    }

    const values = {
      code: input.code,
      name: input.name,
      country: input.country,
      functionalCurrency: input.functionalCurrency,
      parentId: input.parentId,
      ownershipPct: input.parentId ? input.ownershipPct.toString() : "100",
      method: input.parentId ? input.method : ("full" as const),
      acquisitionEquity: input.parentId ? input.acquisitionEquity : null,
    };

    await db.transaction(async (tx) => {
      if (input.id) {
        const before = all.find((e) => e.id === input.id);
        if (!before) throw new UserError("Entity not found.");
        await tx
          .update(entities)
          .set(values)
          .where(and(eq(entities.id, input.id), eq(entities.orgId, current.orgId)));
        await writeAudit(
          current,
          {
            action: "entity.updated",
            targetType: "entity",
            targetId: input.id,
            details: { before: pick(before), after: values },
          },
          tx,
        );
      } else {
        const [created] = await tx
          .insert(entities)
          .values({ ...values, orgId: current.orgId })
          .returning({ id: entities.id });
        await writeAudit(
          current,
          { action: "entity.created", targetType: "entity", targetId: created.id, details: values },
          tx,
        );
      }
    });

    revalidatePath("/entities");
  }, "Entity saved");
}

export async function setEntityActive(entityId: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("structure.manage");
    const [entity] = await db
      .select()
      .from(entities)
      .where(and(eq(entities.id, entityId), eq(entities.orgId, current.orgId)));
    if (!entity) throw new UserError("Entity not found.");

    if (!active) {
      const [child] = await db
        .select({ id: entities.id })
        .from(entities)
        .where(and(eq(entities.parentId, entityId), eq(entities.active, true), ne(entities.id, entityId)))
        .limit(1);
      if (child) throw new UserError("Deactivate or move its subsidiaries first.");
      if (entity.parentId === null) {
        const [other] = await db
          .select({ id: entities.id })
          .from(entities)
          .where(and(eq(entities.orgId, current.orgId), ne(entities.id, entityId), isNull(entities.parentId)))
          .limit(1);
        if (!other) throw new UserError("The group parent cannot be deactivated.");
      }
    }

    await db.transaction(async (tx) => {
      await tx.update(entities).set({ active }).where(eq(entities.id, entityId));
      await writeAudit(
        current,
        { action: active ? "entity.activated" : "entity.deactivated", targetType: "entity", targetId: entityId, details: { code: entity.code } },
        tx,
      );
    });
    revalidatePath("/entities");
  });
}

function pick(e: typeof entities.$inferSelect) {
  return {
    code: e.code,
    name: e.name,
    country: e.country,
    functionalCurrency: e.functionalCurrency,
    parentId: e.parentId,
    ownershipPct: e.ownershipPct,
    method: e.method,
    acquisitionEquity: e.acquisitionEquity,
  };
}
