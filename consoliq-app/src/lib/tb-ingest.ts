import "server-only";
import Decimal from "decimal.js";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { entities, entityAccounts, trialBalanceLines, trialBalances, type Role } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { UserError } from "@/lib/action";
import { periodLabel } from "@/lib/format";
import { assertPeriodOpen } from "@/lib/periods";
import { autoMapTrialBalanceAccounts } from "@/lib/auto-map";
import { toMoneyString } from "@/lib/money";

export type IngestLine = {
  code: string;
  name: string;
  debit: Decimal.Value;
  credit: Decimal.Value;
  partnerCode?: string | null;
  sourceRow?: number | null;
};

const EDITABLE = ["draft", "rejected"] as const;

type Actor = {
  id: string;
  orgId: string;
  email: string;
  role: Role;
};

/** Shared by Excel upload and POST /api/v1/trial-balances. */
export async function ingestTrialBalance(opts: {
  actor: Actor;
  entityId: string;
  periodId: string;
  lines: IngestLine[];
  source: "upload" | "api";
  fileName?: string | null;
}) {
  const { actor, entityId, periodId, source } = opts;
  const [entity] = await db
    .select()
    .from(entities)
    .where(and(eq(entities.id, entityId), eq(entities.orgId, actor.orgId)));
  if (!entity) throw new UserError("Entity not found.");
  if (!entity.active) throw new UserError("This entity is inactive.");

  const period = await assertPeriodOpen(actor.orgId, periodId);

  const [existing] = await db
    .select()
    .from(trialBalances)
    .where(and(eq(trialBalances.entityId, entityId), eq(trialBalances.periodId, periodId)));
  if (existing && !EDITABLE.includes(existing.status as (typeof EDITABLE)[number])) {
    throw new UserError(
      `The ${periodLabel(period)} trial balance for ${entity.code} is ${existing.status}. Reopen it before replacing.`,
    );
  }

  const orgEntities = await db
    .select({ id: entities.id, code: entities.code })
    .from(entities)
    .where(eq(entities.orgId, actor.orgId));
  const entityByCode = new Map(orgEntities.map((e) => [e.code.toUpperCase(), e.id]));

  type Parsed = {
    code: string;
    name: string;
    debit: Decimal;
    credit: Decimal;
    partnerId: string | null;
    row: number | null;
  };
  const merged = new Map<string, Parsed>();
  const errors: string[] = [];

  opts.lines.forEach((raw, i) => {
    const code = raw.code?.trim() ?? "";
    const name = (raw.name?.trim() || code).trim();
    if (!code) return;
    if (/^total/i.test(code) || /^total/i.test(name)) return;

    let debit = new Decimal(raw.debit || 0);
    let credit = new Decimal(raw.credit || 0);
    if (debit.isNeg()) [debit, credit] = [new Decimal(0), credit.plus(debit.abs())];
    if (credit.isNeg()) [debit, credit] = [debit.plus(credit.abs()), new Decimal(0)];

    let partnerId: string | null = null;
    const partnerCode = raw.partnerCode?.trim().toUpperCase() ?? "";
    if (partnerCode) {
      partnerId = entityByCode.get(partnerCode) ?? null;
      if (!partnerId) errors.push(`Line ${i + 1}: partner "${partnerCode}" not found`);
      else if (partnerId === entityId) errors.push(`Line ${i + 1}: entity cannot be its own partner`);
    }

    const key = `${code}|${partnerId ?? ""}`;
    const prev = merged.get(key);
    if (prev) {
      prev.debit = prev.debit.plus(debit);
      prev.credit = prev.credit.plus(credit);
    } else {
      merged.set(key, {
        code,
        name,
        debit,
        credit,
        partnerId,
        row: raw.sourceRow ?? i + 1,
      });
    }
  });

  if (errors.length) throw new UserError(errors.slice(0, 5).join(". "));
  const lines = [...merged.values()].filter((l) => !l.debit.isZero() || !l.credit.isZero());
  if (!lines.length) throw new UserError("No account balances found.");

  const totalDr = lines.reduce((s, l) => s.plus(l.debit), new Decimal(0));
  const totalCr = lines.reduce((s, l) => s.plus(l.credit), new Decimal(0));
  const diff = totalDr.minus(totalCr);
  if (diff.abs().gt(0.01)) {
    throw new UserError(
      `Trial balance does not balance: debits ${totalDr.toFixed(2)}, credits ${totalCr.toFixed(2)}, difference ${diff.toFixed(2)}.`,
    );
  }

  const tbId = await db.transaction(async (tx) => {
    const accountNames = new Map<string, string>();
    for (const l of lines) if (!accountNames.has(l.code)) accountNames.set(l.code, l.name);

    for (const [code, name] of accountNames) {
      await tx
        .insert(entityAccounts)
        .values({ entityId, code, name })
        .onConflictDoUpdate({ target: [entityAccounts.entityId, entityAccounts.code], set: { name } });
    }
    const accounts = await tx
      .select({ id: entityAccounts.id, code: entityAccounts.code })
      .from(entityAccounts)
      .where(and(eq(entityAccounts.entityId, entityId), inArray(entityAccounts.code, [...accountNames.keys()])));
    const accountId = new Map(accounts.map((a) => [a.code, a.id]));

    const [tb] = await tx
      .insert(trialBalances)
      .values({
        entityId,
        periodId,
        status: "draft",
        source,
        fileName: opts.fileName ?? (source === "api" ? "api-ingest" : null),
        uploadedBy: actor.id,
      })
      .onConflictDoUpdate({
        target: [trialBalances.entityId, trialBalances.periodId],
        set: {
          status: "draft",
          source,
          fileName: opts.fileName ?? (source === "api" ? "api-ingest" : null),
          uploadedBy: actor.id,
          submittedBy: null,
          submittedAt: null,
          reviewedBy: null,
          reviewedAt: null,
          reviewComment: null,
        },
      })
      .returning({ id: trialBalances.id });

    await tx.delete(trialBalanceLines).where(eq(trialBalanceLines.trialBalanceId, tb.id));
    await tx.insert(trialBalanceLines).values(
      lines.map((l) => ({
        trialBalanceId: tb.id,
        entityAccountId: accountId.get(l.code)!,
        debit: toMoneyString(l.debit),
        credit: toMoneyString(l.credit),
        counterpartyEntityId: l.partnerId,
        sourceRow: l.row,
      })),
    );

    await writeAudit(
      actor as Parameters<typeof writeAudit>[0],
      {
        action: "tb.uploaded",
        targetType: "trial_balance",
        targetId: tb.id,
        details: {
          code: entity.code,
          period: periodLabel(period),
          source,
          file: opts.fileName ?? null,
          lines: lines.length,
          totalDebit: totalDr.toFixed(2),
          totalCredit: totalCr.toFixed(2),
        },
      },
      tx,
    );
    return tb.id;
  });

  const mapResult = await autoMapTrialBalanceAccounts({
    orgId: actor.orgId,
    tbId,
    actor: {
      id: actor.id,
      email: actor.email,
      role: actor.role,
      orgId: actor.orgId,
    },
    entityCode: entity.code,
  });

  return {
    tbId,
    entityCode: entity.code,
    lines: lines.length,
    totalDebit: totalDr.toFixed(2),
    totalCredit: totalCr.toFixed(2),
    mapped: mapResult.mapped,
    unmapped: mapResult.unmapped,
    unmappedCodes: mapResult.unmappedAccounts.slice(0, 8).map((a) => a.code),
  };
}
