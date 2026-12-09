"use server";

import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { and, eq, inArray, max } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { entities, groupAccounts, journalLines, journals } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { runAction, UserError, type ActionResult } from "@/lib/action";
import { periodLabel } from "@/lib/format";
import { parseAmount, toMoneyString } from "@/lib/money";
import { assertPeriodOpen } from "@/lib/periods";
import { canBypassSoD } from "@/lib/permissions";
import { requireAction, type CurrentUser } from "@/lib/session";

const EDITABLE = ["draft", "rejected"] as const;

const lineSchema = z.object({
  groupAccountId: z.uuid("Choose a group account"),
  entityId: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(z.uuid().nullable()),
  debit: z.string().optional().default(""),
  credit: z.string().optional().default(""),
  memo: z
    .string()
    .optional()
    .transform((v) => (v?.trim() ? v.trim() : null)),
});

const journalSchema = z.object({
  id: z.uuid().optional(),
  periodId: z.uuid(),
  description: z.string().trim().min(3, "Description is required"),
  lines: z.array(lineSchema).min(2, "Add at least two lines"),
});

type ParsedLine = {
  groupAccountId: string;
  entityId: string | null;
  debit: Decimal;
  credit: Decimal;
  memo: string | null;
};

function parseLines(raw: z.infer<typeof lineSchema>[]): ParsedLine[] {
  const errors: string[] = [];
  const lines: ParsedLine[] = [];
  raw.forEach((l, i) => {
    let debit = new Decimal(0);
    let credit = new Decimal(0);
    try {
      debit = parseAmount(l.debit ?? "") ?? new Decimal(0);
      credit = parseAmount(l.credit ?? "") ?? new Decimal(0);
    } catch (err) {
      errors.push(`Line ${i + 1}: ${(err as Error).message}`);
      return;
    }
    if (debit.isNeg() || credit.isNeg()) {
      errors.push(`Line ${i + 1}: debit and credit cannot be negative`);
      return;
    }
    if (debit.isZero() && credit.isZero()) {
      errors.push(`Line ${i + 1}: enter a debit or a credit`);
      return;
    }
    if (!debit.isZero() && !credit.isZero()) {
      errors.push(`Line ${i + 1}: use either debit or credit, not both`);
      return;
    }
    lines.push({
      groupAccountId: l.groupAccountId,
      entityId: l.entityId,
      debit,
      credit,
      memo: l.memo,
    });
  });
  if (errors.length) throw new UserError(errors.slice(0, 4).join(". "));
  return lines;
}

function parseJournalForm(formData: FormData) {
  const count = Number(formData.get("lineCount") ?? 0);
  const lines = Array.from({ length: count }, (_, i) => ({
    groupAccountId: String(formData.get(`line_${i}_account`) ?? ""),
    entityId: String(formData.get(`line_${i}_entity`) ?? ""),
    debit: String(formData.get(`line_${i}_debit`) ?? ""),
    credit: String(formData.get(`line_${i}_credit`) ?? ""),
    memo: String(formData.get(`line_${i}_memo`) ?? ""),
  })).filter((l) => l.groupAccountId || l.debit || l.credit || l.memo || l.entityId);

  return journalSchema.parse({
    id: formData.get("id") || undefined,
    periodId: formData.get("periodId"),
    description: formData.get("description"),
    lines,
  });
}

async function validateRefs(orgId: string, lines: ParsedLine[]) {
  const accountIds = [...new Set(lines.map((l) => l.groupAccountId))];
  const entityIds = [...new Set(lines.map((l) => l.entityId).filter(Boolean))] as string[];
  const acc = await db
    .select({ id: groupAccounts.id })
    .from(groupAccounts)
    .where(and(eq(groupAccounts.orgId, orgId), inArray(groupAccounts.id, accountIds)));
  if (acc.length !== accountIds.length) throw new UserError("One or more group accounts were not found.");
  if (entityIds.length) {
    const ents = await db
      .select({ id: entities.id })
      .from(entities)
      .where(and(eq(entities.orgId, orgId), inArray(entities.id, entityIds)));
    if (ents.length !== entityIds.length) throw new UserError("One or more entities were not found.");
  }
}

async function loadEditableJournal(current: CurrentUser, journalId: string) {
  const [row] = await db
    .select()
    .from(journals)
    .where(and(eq(journals.id, journalId), eq(journals.orgId, current.orgId)));
  if (!row) throw new UserError("Journal not found.");
  await assertPeriodOpen(current.orgId, row.periodId);
  if (!EDITABLE.includes(row.status as (typeof EDITABLE)[number])) {
    throw new UserError(`This journal is ${row.status} and cannot be changed.`);
  }
  return row;
}

export async function saveJournal(formData: FormData): Promise<ActionResult<string>> {
  return runAction(async () => {
    const current = await requireAction("journal.create");
    const input = parseJournalForm(formData);
    const period = await assertPeriodOpen(current.orgId, input.periodId);
    const lines = parseLines(input.lines);
    const totalDr = lines.reduce((s, l) => s.plus(l.debit), new Decimal(0));
    const totalCr = lines.reduce((s, l) => s.plus(l.credit), new Decimal(0));
    if (totalDr.minus(totalCr).abs().gt(0.01)) {
      throw new UserError(
        `Journal does not balance: debits ${totalDr.toFixed(2)}, credits ${totalCr.toFixed(2)}.`,
      );
    }
    await validateRefs(current.orgId, lines);

    const journalId = await db.transaction(async (tx) => {
      if (input.id) {
        const existing = await loadEditableJournal(current, input.id);
        if (existing.createdBy !== current.id && current.role !== "admin" && current.role !== "controller") {
          throw new UserError("Only the creator can edit this draft.");
        }
        await tx
          .update(journals)
          .set({
            description: input.description,
            status: "draft",
            submittedAt: null,
            reviewedBy: null,
            reviewedAt: null,
            reviewComment: null,
          })
          .where(eq(journals.id, input.id));
        await tx.delete(journalLines).where(eq(journalLines.journalId, input.id));
        await tx.insert(journalLines).values(
          lines.map((l) => ({
            journalId: input.id!,
            entityId: l.entityId,
            groupAccountId: l.groupAccountId,
            debit: toMoneyString(l.debit),
            credit: toMoneyString(l.credit),
            memo: l.memo,
          })),
        );
        await writeAudit(
          current,
          {
            action: "journal.updated",
            targetType: "journal",
            targetId: input.id,
            details: { number: existing.number, period: periodLabel(period), lines: lines.length },
          },
          tx,
        );
        return input.id;
      }

      const [next] = await tx
        .select({ n: max(journals.number) })
        .from(journals)
        .where(eq(journals.orgId, current.orgId));
      const number = (next?.n ?? 0) + 1;
      const [created] = await tx
        .insert(journals)
        .values({
          orgId: current.orgId,
          periodId: input.periodId,
          number,
          description: input.description,
          status: "draft",
          createdBy: current.id,
        })
        .returning({ id: journals.id });
      await tx.insert(journalLines).values(
        lines.map((l) => ({
          journalId: created.id,
          entityId: l.entityId,
          groupAccountId: l.groupAccountId,
          debit: toMoneyString(l.debit),
          credit: toMoneyString(l.credit),
          memo: l.memo,
        })),
      );
      await writeAudit(
        current,
        {
          action: "journal.created",
          targetType: "journal",
          targetId: created.id,
          details: { number, period: periodLabel(period), lines: lines.length },
        },
        tx,
      );
      return created.id;
    });

    revalidatePath("/journals");
    revalidatePath(`/journals/${journalId}`);
    return journalId;
  }, "Journal saved");
}

export async function submitJournal(journalId: string): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("journal.create");
    const journal = await loadEditableJournal(current, journalId);
    const lines = await db.select().from(journalLines).where(eq(journalLines.journalId, journalId));
    if (lines.length < 2) throw new UserError("Add at least two lines before submitting.");
    const dr = lines.reduce((s, l) => s.plus(l.debit), new Decimal(0));
    const cr = lines.reduce((s, l) => s.plus(l.credit), new Decimal(0));
    if (dr.minus(cr).abs().gt(0.01)) throw new UserError("Journal does not balance.");

    await db.transaction(async (tx) => {
      await tx
        .update(journals)
        .set({ status: "submitted", submittedAt: new Date(), reviewComment: null })
        .where(eq(journals.id, journalId));
      await writeAudit(
        current,
        { action: "journal.submitted", targetType: "journal", targetId: journalId, details: { number: journal.number } },
        tx,
      );
    });
    revalidatePath(`/journals/${journalId}`);
    revalidatePath("/journals");
    revalidatePath("/review");
  }, "Submitted for review");
}

export async function reviewJournal(
  journalId: string,
  decision: "approve" | "reject",
  comment?: string,
): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("journal.review");
    const input = z
      .object({
        decision: z.enum(["approve", "reject"]),
        comment: z.string().trim().max(1000).optional(),
      })
      .refine((v) => v.decision === "approve" || (v.comment && v.comment.length >= 3), {
        message: "Give a reason when rejecting.",
      })
      .parse({ decision, comment });

    const [journal] = await db
      .select()
      .from(journals)
      .where(and(eq(journals.id, journalId), eq(journals.orgId, current.orgId)));
    if (!journal) throw new UserError("Journal not found.");
    await assertPeriodOpen(current.orgId, journal.periodId);
    if (journal.status !== "submitted") throw new UserError("Only submitted journals can be reviewed.");
    if (!canBypassSoD(current.role) && journal.createdBy === current.id) {
      throw new UserError("Segregation of duties: you cannot review a journal you created.");
    }

    await db.transaction(async (tx) => {
      await tx
        .update(journals)
        .set({
          status: input.decision === "approve" ? "approved" : "rejected",
          reviewedBy: current.id,
          reviewedAt: new Date(),
          reviewComment: input.comment || null,
        })
        .where(eq(journals.id, journalId));
      await writeAudit(
        current,
        {
          action: input.decision === "approve" ? "journal.approved" : "journal.rejected",
          targetType: "journal",
          targetId: journalId,
          details: { number: journal.number, comment: input.comment || null },
        },
        tx,
      );
    });
    revalidatePath(`/journals/${journalId}`);
    revalidatePath("/journals");
    revalidatePath("/consolidation");
    revalidatePath("/review");
  }, decision === "approve" ? "Journal approved" : "Journal rejected");
}

export async function deleteDraftJournal(journalId: string): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("journal.create");
    const journal = await loadEditableJournal(current, journalId);
    if (journal.createdBy !== current.id && current.role !== "admin") {
      throw new UserError("Only the creator can delete this draft.");
    }
    await db.transaction(async (tx) => {
      await tx.delete(journalLines).where(eq(journalLines.journalId, journalId));
      await tx.delete(journals).where(eq(journals.id, journalId));
      await writeAudit(
        current,
        { action: "journal.deleted", targetType: "journal", targetId: journalId, details: { number: journal.number } },
        tx,
      );
    });
    revalidatePath("/journals");
  }, "Journal deleted");
}
