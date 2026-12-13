"use server";

import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { entities } from "@/db/schema";
import { runAction, UserError, type ActionResult } from "@/lib/action";
import { persistFxRates } from "@/lib/fx-persist";
import { autoRatesForPeriod } from "@/lib/fx-rates";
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

    await persistFxRates({ actor: current, period, rows, source: "manual" });
    revalidatePath("/fx");
  }, "FX rates saved");
}

export async function autoFillLatestFxRates(periodId: string): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("fx.manage");
    const period = await assertPeriodOpen(current.orgId, periodId);

    const entityRows = await db
      .select({ currency: entities.functionalCurrency })
      .from(entities)
      .where(and(eq(entities.orgId, current.orgId), eq(entities.active, true)));
    const currencies = [...new Set(entityRows.map((e) => e.currency))]
      .filter((c) => c !== current.presentationCurrency)
      .sort();
    if (!currencies.length) throw new UserError("No foreign currencies to fill.");

    const rows = await autoRatesForPeriod({
      currencies,
      presentation: current.presentationCurrency,
      year: period.year,
      month: period.month,
    });
    await persistFxRates({ actor: current, period, rows, source: "auto" });
    revalidatePath("/fx");
  }, "Latest market rates applied");
}
