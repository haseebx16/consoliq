"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { periods } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { runAction, UserError, type ActionResult } from "@/lib/action";
import { requireAction } from "@/lib/session";
import { periodLabel } from "@/lib/format";

const periodSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  specialPeriod: z.coerce.number().int().min(0).max(3).default(0),
});

export async function createPeriod(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("periods.manage");
    const input = periodSchema.parse(Object.fromEntries(formData));
    await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(periods)
        .values({
          orgId: current.orgId,
          year: input.year,
          month: input.month,
          specialPeriod: input.specialPeriod,
        })
        .returning({ id: periods.id });
      await writeAudit(
        current,
        {
          action: "period.created",
          targetType: "period",
          targetId: created.id,
          details: { period: periodLabel(input) },
        },
        tx,
      );
    });
    revalidatePath("/periods");
  }, "Period created");
}

export async function setPeriodLock(periodId: string, lock: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction(lock ? "periods.lock" : "periods.unlock");
    const [period] = await db
      .select()
      .from(periods)
      .where(and(eq(periods.id, periodId), eq(periods.orgId, current.orgId)));
    if (!period) throw new UserError("Period not found.");
    if (lock && period.status === "locked") throw new UserError("Period is already locked.");
    if (!lock && period.status === "open") throw new UserError("Period is already open.");

    await db.transaction(async (tx) => {
      await tx
        .update(periods)
        .set(lock ? { status: "locked", lockedBy: current.id, lockedAt: new Date() } : { status: "open", lockedBy: null, lockedAt: null })
        .where(eq(periods.id, periodId));
      await writeAudit(
        current,
        { action: lock ? "period.locked" : "period.unlocked", targetType: "period", targetId: periodId, details: { period: periodLabel(period) } },
        tx,
      );
    });
    revalidatePath("/periods");
  }, lock ? "Period locked" : "Period unlocked");
}
