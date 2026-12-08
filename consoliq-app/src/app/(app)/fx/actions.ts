"use server";

import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/db";
import { fxRates } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { runAction, UserError, type ActionResult } from "@/lib/action";
import { periodLabel } from "@/lib/format";
import { assertPeriodOpen } from "@/lib/periods";
import { requireAction } from "@/lib/session";

const rate = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} rate is required`)
    .refine((v) => {
      try {
        return new Decimal(v).gt(0);
      } catch {
        return false;
      }
    }, `${label} rate must be a positive number`);

const rowSchema = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/),
  closing: rate("Closing"),
  average: rate("Average"),
  historical: rate("Historical"),
});

export async function saveFxRates(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("fx.manage");
    const periodId = z.uuid().parse(formData.get("periodId"));
    const period = await assertPeriodOpen(current.orgId, periodId);

    const currencies = formData.getAll("currency").map(String);
    const rows = currencies.map((currency) =>
      rowSchema.parse({
        currency,
        closing: formData.get(`closing_${currency}`),
        average: formData.get(`average_${currency}`),
        historical: formData.get(`historical_${currency}`),
      }),
    );
    if (!rows.length) throw new UserError("No currencies to save.");

    await db.transaction(async (tx) => {
      for (const r of rows) {
        await tx
          .insert(fxRates)
          .values({ orgId: current.orgId, periodId, ...r })
          .onConflictDoUpdate({
            target: [fxRates.periodId, fxRates.currency],
            set: { closing: r.closing, average: r.average, historical: r.historical },
          });
      }
      await writeAudit(
        current,
        { action: "fx.saved", targetType: "period", targetId: periodId, details: { period: periodLabel(period), rates: rows } },
        tx,
      );
    });
    revalidatePath("/fx");
  }, "FX rates saved");
}
