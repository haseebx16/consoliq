"use server";

import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { aiNotes, consolidationLines, consolidationRuns, groupAccounts, periods } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { runAction, UserError, type ActionResult } from "@/lib/action";
import { draftVarianceNotes, buildVariance } from "@/lib/ai/variance";
import { periodLabel } from "@/lib/format";
import { getLatestReport } from "@/lib/reports";
import { assertPeriodOpen } from "@/lib/periods";
import { canBypassSoD } from "@/lib/permissions";
import { requireAction } from "@/lib/session";

async function accountTotals(runId: string) {
  const lines = await db
    .select({
      accountId: consolidationLines.groupAccountId,
      amount: consolidationLines.amount,
      code: groupAccounts.code,
      name: groupAccounts.name,
      type: groupAccounts.type,
    })
    .from(consolidationLines)
    .innerJoin(groupAccounts, eq(groupAccounts.id, consolidationLines.groupAccountId))
    .where(eq(consolidationLines.runId, runId));

  const map = new Map<string, { accountId: string; code: string; name: string; type: string; amount: Decimal }>();
  for (const l of lines) {
    const prev = map.get(l.accountId);
    const amt = new Decimal(l.amount);
    if (prev) prev.amount = prev.amount.plus(amt);
    else {
      map.set(l.accountId, {
        accountId: l.accountId,
        code: l.code,
        name: l.name,
        type: l.type,
        amount: amt,
      });
    }
  }
  return [...map.values()];
}

export async function generateVarianceNotes(periodId: string): Promise<ActionResult<{ count: number; engine: string }>> {
  return runAction(async () => {
    const current = await requireAction("ai.generate");
    const id = z.uuid().parse(periodId);
    const period = await assertPeriodOpen(current.orgId, id);

    const currentReport = await getLatestReport(current.orgId, id, current.presentationCurrency);
    if (!currentReport) throw new UserError("Run consolidation for this period before generating variance notes.");

    // Prior calendar month
    const priorMonth = period.month === 1 ? 12 : period.month - 1;
    const priorYear = period.month === 1 ? period.year - 1 : period.year;
    const [priorPeriod] = await db
      .select()
      .from(periods)
      .where(
        and(
          eq(periods.orgId, current.orgId),
          eq(periods.year, priorYear),
          eq(periods.month, priorMonth),
          eq(periods.specialPeriod, 0),
        ),
      );
    if (!priorPeriod) {
      throw new UserError(
        `No prior period (${periodLabel({ year: priorYear, month: priorMonth })}) found. Open that period and consolidate it first.`,
      );
    }

    const [priorRun] = await db
      .select()
      .from(consolidationRuns)
      .where(and(eq(consolidationRuns.orgId, current.orgId), eq(consolidationRuns.periodId, priorPeriod.id)))
      .orderBy(desc(consolidationRuns.createdAt))
      .limit(1);
    if (!priorRun) {
      throw new UserError(`Consolidate ${periodLabel(priorPeriod)} first so there is a prior baseline.`);
    }

    const [currentTotals, priorTotals] = await Promise.all([
      accountTotals(currentReport.run.id),
      accountTotals(priorRun.id),
    ]);
    const rows = buildVariance(currentTotals, priorTotals);
    const { notes, engine } = await draftVarianceNotes(
      rows,
      periodLabel(period),
      periodLabel(priorPeriod),
      current.orgName,
    );

    await db.transaction(async (tx) => {
      // Replace prior drafts for this period only (keep approved notes).
      await tx
        .delete(aiNotes)
        .where(
          and(eq(aiNotes.orgId, current.orgId), eq(aiNotes.periodId, id), eq(aiNotes.status, "draft")),
        );

      for (const n of notes) {
        const [created] = await tx
          .insert(aiNotes)
          .values({
            orgId: current.orgId,
            periodId: id,
            groupAccountId: n.groupAccountId,
            content: n.content,
            status: "draft",
            createdBy: current.id,
          })
          .returning({ id: aiNotes.id });
        await writeAudit(
          current,
          {
            action: "ai_note.generated",
            targetType: "ai_note",
            targetId: created.id,
            details: { period: periodLabel(period), engine, accountId: n.groupAccountId },
          },
          tx,
        );
      }
    });

    revalidatePath("/ai-notes");
    return { count: notes.length, engine };
  }, "Variance notes drafted");
}

export async function updateNoteContent(noteId: string, content: string): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("ai.generate");
    const text = z.string().trim().min(10, "Note is too short").max(8000).parse(content);
    const [note] = await db
      .select()
      .from(aiNotes)
      .where(and(eq(aiNotes.id, noteId), eq(aiNotes.orgId, current.orgId)));
    if (!note) throw new UserError("Note not found.");
    await assertPeriodOpen(current.orgId, note.periodId);
    if (note.status !== "draft" && note.status !== "rejected") {
      throw new UserError("Only draft or rejected notes can be edited.");
    }
    await db.update(aiNotes).set({ content: text, status: "draft" }).where(eq(aiNotes.id, noteId));
    await writeAudit(current, { action: "ai_note.edited", targetType: "ai_note", targetId: noteId });
    revalidatePath("/ai-notes");
  }, "Note updated");
}

export async function submitNote(noteId: string): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("ai.generate");
    const [note] = await db
      .select()
      .from(aiNotes)
      .where(and(eq(aiNotes.id, noteId), eq(aiNotes.orgId, current.orgId)));
    if (!note) throw new UserError("Note not found.");
    await assertPeriodOpen(current.orgId, note.periodId);
    if (note.status !== "draft" && note.status !== "rejected") throw new UserError("Only drafts can be submitted.");
    await db.update(aiNotes).set({ status: "submitted" }).where(eq(aiNotes.id, noteId));
    await writeAudit(current, { action: "ai_note.submitted", targetType: "ai_note", targetId: noteId });
    revalidatePath("/ai-notes");
    revalidatePath("/review");
  }, "Submitted for approval");
}

export async function reviewNote(
  noteId: string,
  decision: "approve" | "reject",
  comment?: string,
): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("ai.review");
    const input = z
      .object({
        decision: z.enum(["approve", "reject"]),
        comment: z.string().trim().max(1000).optional(),
      })
      .refine((v) => v.decision === "approve" || (v.comment && v.comment.length >= 3), {
        message: "Give a reason when rejecting.",
      })
      .parse({ decision, comment });

    const [note] = await db
      .select()
      .from(aiNotes)
      .where(and(eq(aiNotes.id, noteId), eq(aiNotes.orgId, current.orgId)));
    if (!note) throw new UserError("Note not found.");
    await assertPeriodOpen(current.orgId, note.periodId);
    if (note.status !== "submitted") throw new UserError("Only submitted notes can be reviewed.");
    if (!canBypassSoD(current.role) && note.createdBy === current.id) {
      throw new UserError("Segregation of duties: you cannot approve a note you generated.");
    }

    await db
      .update(aiNotes)
      .set({
        status: input.decision === "approve" ? "approved" : "rejected",
        reviewedBy: current.id,
        reviewedAt: new Date(),
      })
      .where(eq(aiNotes.id, noteId));
    await writeAudit(current, {
      action: input.decision === "approve" ? "ai_note.approved" : "ai_note.rejected",
      targetType: "ai_note",
      targetId: noteId,
      details: { comment: input.comment || null },
    });
    revalidatePath("/ai-notes");
    revalidatePath("/review");
  }, decision === "approve" ? "Note approved" : "Note rejected");
}

export async function deleteDraftNote(noteId: string): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("ai.generate");
    const [note] = await db
      .select()
      .from(aiNotes)
      .where(and(eq(aiNotes.id, noteId), eq(aiNotes.orgId, current.orgId)));
    if (!note) throw new UserError("Note not found.");
    await assertPeriodOpen(current.orgId, note.periodId);
    if (note.status !== "draft" && note.status !== "rejected") {
      throw new UserError("Only draft or rejected notes can be deleted.");
    }
    await db.delete(aiNotes).where(eq(aiNotes.id, noteId));
    await writeAudit(current, { action: "ai_note.deleted", targetType: "ai_note", targetId: noteId });
    revalidatePath("/ai-notes");
  }, "Note deleted");
}
