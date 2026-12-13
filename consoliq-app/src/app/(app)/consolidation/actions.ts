"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { consolidationLines, consolidationRuns } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { runAction, UserError, type ActionResult } from "@/lib/action";
import { loadAndConsolidate } from "@/lib/consolidation/load";
import { periodLabel } from "@/lib/format";
import { assertPeriodOpen, getPeriod } from "@/lib/periods";
import { requireAction } from "@/lib/session";

export async function runConsolidation(
  periodId: string,
  opts: { includeUnapproved?: boolean; includeUnapprovedJournals?: boolean } = {},
): Promise<ActionResult<{ runId: string; warnings: string[]; preview: boolean }>> {
  return runAction(async () => {
    const current = await requireAction("consolidation.run");
    const id = z.uuid().parse(periodId);
    const period = await assertPeriodOpen(current.orgId, id);

    const { result, previewEntities, previewJournals, missingEntities } = await loadAndConsolidate(
      current.orgId,
      id,
      current.presentationCurrency,
      {
        includeUnapproved: opts.includeUnapproved,
        includeUnapprovedJournals: opts.includeUnapprovedJournals,
      },
    );

    if (result.errors.length) throw new UserError(result.errors.join(" "));
    if (!result.includedEntityIds.length) {
      throw new UserError(
        missingEntities.length
          ? `No entities have an ${opts.includeUnapproved ? "uploaded" : "approved"} trial balance for ${periodLabel(period)}.`
          : "Nothing to consolidate.",
      );
    }

    const preview = previewEntities.length > 0 || previewJournals.length > 0;
    const warnings = [
      ...result.warnings,
      ...previewEntities.map(
        (e) => `${e.code}'s trial balance is ${e.status}. This is a preview run, not a final consolidation.`,
      ),
      ...previewJournals.map((j) => {
        const label = `GJ-${String(j.number).padStart(4, "0")}`;
        return `${label} is ${j.status}. Unapproved adjustments are included in this preview only.`;
      }),
    ];

    const runId = await db.transaction(async (tx) => {
      // Keep only the latest run per period.
      const previous = await tx
        .select({ id: consolidationRuns.id })
        .from(consolidationRuns)
        .where(and(eq(consolidationRuns.orgId, current.orgId), eq(consolidationRuns.periodId, id)));
      for (const p of previous) {
        await tx.delete(consolidationLines).where(eq(consolidationLines.runId, p.id));
        await tx.delete(consolidationRuns).where(eq(consolidationRuns.id, p.id));
      }

      const [run] = await tx
        .insert(consolidationRuns)
        .values({
          orgId: current.orgId,
          periodId: id,
          runBy: current.id,
          warnings,
          preview,
          entityIds: result.includedEntityIds,
        })
        .returning({ id: consolidationRuns.id });

      if (result.lines.length) {
        // Insert in chunks so we stay under Postgres parameter limits.
        const chunk = 400;
        for (let i = 0; i < result.lines.length; i += chunk) {
          const slice = result.lines.slice(i, i + chunk);
          await tx.insert(consolidationLines).values(
            slice.map((l) => ({
              runId: run.id,
              groupAccountId: l.accountId,
              entityId: l.entityId,
              stage: l.stage,
              localAmount: l.localAmount?.toFixed(2) ?? null,
              rate: l.rate?.toString() ?? null,
              amount: l.amount.toFixed(2),
              sourceType: l.sourceType,
              sourceId: l.sourceId,
              note: l.note,
            })),
          );
        }
      }

      await writeAudit(
        current,
        {
          action: preview ? "consolidation.preview" : "consolidation.run",
          targetType: "consolidation_run",
          targetId: run.id,
          details: {
            period: periodLabel(period),
            entities: result.includedEntityIds.length,
            lines: result.lines.length,
            warnings: warnings.length,
            preview,
            includeUnapprovedJournals: Boolean(opts.includeUnapprovedJournals),
          },
        },
        tx,
      );
      return run.id;
    });

    revalidatePath("/consolidation");
    revalidatePath("/dashboard");
    return { runId, warnings, preview };
  }, opts.includeUnapproved || opts.includeUnapprovedJournals ? "Preview consolidation saved" : "Consolidation saved");
}

export async function getLatestRunId(periodId: string) {
  const current = await requireAction("reports.view");
  await getPeriod(current.orgId, periodId);
  const [run] = await db
    .select({ id: consolidationRuns.id })
    .from(consolidationRuns)
    .where(and(eq(consolidationRuns.orgId, current.orgId), eq(consolidationRuns.periodId, periodId)))
    .orderBy(desc(consolidationRuns.createdAt))
    .limit(1);
  return run?.id ?? null;
}
