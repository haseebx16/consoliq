"use server";

import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { entities, entityAccounts, groupAccounts, trialBalanceLines, trialBalances } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { runAction, UserError, type ActionResult } from "@/lib/action";
import { guessTbMapping, TB_COLUMNS, type TbColumnKey } from "@/lib/columns";
import { periodLabel } from "@/lib/format";
import { parseAmount, toMoneyString } from "@/lib/money";
import { assertPeriodOpen } from "@/lib/periods";
import { can, canBypassSoD } from "@/lib/permissions";
import {
  AuthError,
  assertEntityAccess,
  getCurrentUser,
  requireAction,
  type CurrentUser,
} from "@/lib/session";
import { parseSpreadsheet } from "@/lib/spreadsheet";

/** Preparers upload; controllers map — both may edit draft TB lines in-product. */
async function requireTbEdit(): Promise<CurrentUser> {
  const current = await getCurrentUser();
  if (!current) throw new AuthError("You are signed out. Please sign in again.");
  if (!can(current.role, "tb.upload") && !can(current.role, "tb.map")) {
    throw new AuthError("Your role does not allow editing trial balances.");
  }
  return current;
}

const EDITABLE = ["draft", "rejected"] as const;

export type TbPreview = {
  headers: string[];
  sample: string[][];
  rowCount: number;
  guess: Record<TbColumnKey, number | null>;
};

export async function previewTrialBalance(formData: FormData): Promise<ActionResult<TbPreview>> {
  return runAction(async () => {
    await requireAction("tb.upload");
    const sheet = await parseSpreadsheet(formData.get("file") as File);
    return {
      headers: sheet.headers,
      sample: sheet.rows.slice(0, 6),
      rowCount: sheet.rows.length,
      guess: guessTbMapping(sheet.headers),
    };
  });
}

async function loadEntity(current: CurrentUser, entityId: string) {
  assertEntityAccess(current, entityId);
  const [entity] = await db
    .select()
    .from(entities)
    .where(and(eq(entities.id, entityId), eq(entities.orgId, current.orgId)));
  if (!entity) throw new UserError("Entity not found.");
  return entity;
}

function columnIndex(formData: FormData, key: TbColumnKey): number | null {
  const v = formData.get(`col_${key}`);
  if (v === null || v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export async function importTrialBalance(formData: FormData): Promise<ActionResult<string>> {
  return runAction(async () => {
    const current = await requireAction("tb.upload");
    const entityId = z.uuid("Choose an entity").parse(formData.get("entityId"));
    const periodId = z.uuid("Choose a period").parse(formData.get("periodId"));
    const file = formData.get("file") as File;

    const entity = await loadEntity(current, entityId);
    if (!entity.active) throw new UserError("This entity is inactive.");
    const period = await assertPeriodOpen(current.orgId, periodId);

    const [existing] = await db
      .select()
      .from(trialBalances)
      .where(and(eq(trialBalances.entityId, entityId), eq(trialBalances.periodId, periodId)));
    if (existing && !EDITABLE.includes(existing.status as (typeof EDITABLE)[number])) {
      throw new UserError(
        `The ${periodLabel(period)} trial balance for ${entity.code} is ${existing.status}. A reviewer must reopen it before re-uploading.`,
      );
    }

    const col = Object.fromEntries(
      (Object.keys(TB_COLUMNS) as TbColumnKey[]).map((k) => [k, columnIndex(formData, k)]),
    ) as Record<TbColumnKey, number | null>;
    if (col.code === null || col.name === null) throw new UserError("Map the account code and account name columns.");
    const useDrCr = col.debit !== null || col.credit !== null;
    if (!useDrCr && col.balance === null) throw new UserError("Map either Debit/Credit columns or a Net balance column.");

    const sheet = await parseSpreadsheet(file);

    const orgEntities = await db
      .select({ id: entities.id, code: entities.code })
      .from(entities)
      .where(eq(entities.orgId, current.orgId));
    const entityByCode = new Map(orgEntities.map((e) => [e.code.toUpperCase(), e.id]));

    type Parsed = { code: string; name: string; debit: Decimal; credit: Decimal; partnerId: string | null; row: number };
    const errors: string[] = [];
    const merged = new Map<string, Parsed>();

    sheet.rows.forEach((r, i) => {
      const rowNo = i + 2;
      const code = r[col.code!]?.trim() ?? "";
      const name = r[col.name!]?.trim() ?? "";
      if (!code) return; // blank and total rows
      if (/^total/i.test(code) || /^total/i.test(name)) return;

      let debit = new Decimal(0);
      let credit = new Decimal(0);
      try {
        if (useDrCr) {
          const d = col.debit !== null ? parseAmount(r[col.debit] ?? "") : null;
          const c = col.credit !== null ? parseAmount(r[col.credit] ?? "") : null;
          debit = d ?? new Decimal(0);
          credit = c ?? new Decimal(0);
          if (debit.isNeg()) [debit, credit] = [new Decimal(0), credit.plus(debit.abs())];
          if (credit.isNeg()) [debit, credit] = [debit.plus(credit.abs()), new Decimal(0)];
        } else {
          const b = parseAmount(r[col.balance!] ?? "") ?? new Decimal(0);
          if (b.isPos()) debit = b;
          else credit = b.abs();
        }
      } catch (err) {
        errors.push(`Row ${rowNo}: ${(err as Error).message}`);
        return;
      }

      let partnerId: string | null = null;
      const partnerCode = col.partner !== null ? (r[col.partner] ?? "").trim().toUpperCase() : "";
      if (partnerCode) {
        partnerId = entityByCode.get(partnerCode) ?? null;
        if (!partnerId) errors.push(`Row ${rowNo}: partner entity "${partnerCode}" does not exist`);
        else if (partnerId === entityId) errors.push(`Row ${rowNo}: an entity cannot be its own intercompany partner`);
      }

      const key = `${code}|${partnerId ?? ""}`;
      const prev = merged.get(key);
      if (prev) {
        prev.debit = prev.debit.plus(debit);
        prev.credit = prev.credit.plus(credit);
      } else {
        merged.set(key, { code, name: name || code, debit, credit, partnerId, row: rowNo });
      }
    });

    if (errors.length) {
      throw new UserError(`${errors.length} problem(s) in the file. ${errors.slice(0, 4).join(". ")}`);
    }
    const lines = [...merged.values()].filter((l) => !l.debit.isZero() || !l.credit.isZero());
    if (!lines.length) throw new UserError("No account balances found in the file.");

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
        .values({ entityId, periodId, status: "draft", fileName: file.name, uploadedBy: current.id })
        .onConflictDoUpdate({
          target: [trialBalances.entityId, trialBalances.periodId],
          set: {
            status: "draft",
            fileName: file.name,
            uploadedBy: current.id,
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
        current,
        {
          action: "tb.uploaded",
          targetType: "trial_balance",
          targetId: tb.id,
          details: {
            code: entity.code,
            period: periodLabel(period),
            file: file.name,
            lines: lines.length,
            totalDebit: totalDr.toFixed(2),
            totalCredit: totalCr.toFixed(2),
          },
        },
        tx,
      );
      return tb.id;
    });

    revalidatePath("/trial-balances");
    return tbId;
  }, "Trial balance imported");
}

/** Loads a trial balance the current user may edit (draft/rejected, open period, assigned entity). */
async function loadEditableTb(current: CurrentUser, tbId: string) {
  const [tb] = await db
    .select({ tb: trialBalances, entity: entities })
    .from(trialBalances)
    .innerJoin(entities, eq(entities.id, trialBalances.entityId))
    .where(and(eq(trialBalances.id, tbId), eq(entities.orgId, current.orgId)));
  if (!tb) throw new UserError("Trial balance not found.");
  assertEntityAccess(current, tb.entity.id);
  await assertPeriodOpen(current.orgId, tb.tb.periodId);
  if (!EDITABLE.includes(tb.tb.status as (typeof EDITABLE)[number])) {
    throw new UserError(`This trial balance is ${tb.tb.status} and cannot be changed.`);
  }
  return tb;
}

/** Mapping allowed on draft/rejected; admin may also remap while submitted. */
async function loadMappableTb(current: CurrentUser, tbId: string) {
  const [tb] = await db
    .select({ tb: trialBalances, entity: entities })
    .from(trialBalances)
    .innerJoin(entities, eq(entities.id, trialBalances.entityId))
    .where(and(eq(trialBalances.id, tbId), eq(entities.orgId, current.orgId)));
  if (!tb) throw new UserError("Trial balance not found.");
  assertEntityAccess(current, tb.entity.id);
  await assertPeriodOpen(current.orgId, tb.tb.periodId);
  const ok =
    EDITABLE.includes(tb.tb.status as (typeof EDITABLE)[number]) ||
    (tb.tb.status === "submitted" && canBypassSoD(current.role));
  if (!ok) {
    throw new UserError(
      tb.tb.status === "approved"
        ? "Reopen this trial balance before changing mappings."
        : `This trial balance is ${tb.tb.status} and cannot be mapped.`,
    );
  }
  return tb;
}

export async function mapEntityAccount(
  tbId: string,
  entityAccountId: string,
  groupAccountId: string | null,
): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("tb.map");
    const { entity } = await loadMappableTb(current, tbId);

    const [account] = await db
      .select()
      .from(entityAccounts)
      .where(and(eq(entityAccounts.id, entityAccountId), eq(entityAccounts.entityId, entity.id)));
    if (!account) throw new UserError("Account not found.");

    if (groupAccountId) {
      const [ga] = await db
        .select({ id: groupAccounts.id })
        .from(groupAccounts)
        .where(and(eq(groupAccounts.id, groupAccountId), eq(groupAccounts.orgId, current.orgId)));
      if (!ga) throw new UserError("Group account not found.");
    }

    await db.transaction(async (tx) => {
      await tx
        .update(entityAccounts)
        .set({
          groupAccountId,
          mappingSource: groupAccountId ? "manual" : null,
          mappedBy: groupAccountId ? current.id : null,
          mappedAt: groupAccountId ? new Date() : null,
        })
        .where(eq(entityAccounts.id, entityAccountId));
      await writeAudit(
        current,
        {
          action: "mapping.changed",
          targetType: "entity_account",
          targetId: entityAccountId,
          details: { code: `${entity.code}:${account.code}`, from: account.groupAccountId, to: groupAccountId },
        },
        tx,
      );
    });
    revalidatePath(`/trial-balances/${tbId}`);
    revalidatePath("/account-mapping");
  });
}

/** Create a new group (global) account and map a local entity account to it. */
export async function createGroupAccountAndMap(
  tbId: string,
  entityAccountId: string,
  input: {
    code: string;
    name: string;
    type: "asset" | "liability" | "equity" | "revenue" | "expense";
    isIntercompany?: boolean;
  },
): Promise<ActionResult<{ groupAccountId: string }>> {
  return runAction(async () => {
    const current = await requireAction("tb.map");
    const { entity } = await loadMappableTb(current, tbId);

    const code = input.code.trim();
    const name = input.name.trim();
    if (!code || name.length < 2) throw new UserError("Code and name are required for the new group account.");

    const [local] = await db
      .select()
      .from(entityAccounts)
      .where(and(eq(entityAccounts.id, entityAccountId), eq(entityAccounts.entityId, entity.id)));
    if (!local) throw new UserError("Local account not found.");

    const [clash] = await db
      .select({ id: groupAccounts.id })
      .from(groupAccounts)
      .where(and(eq(groupAccounts.orgId, current.orgId), eq(groupAccounts.code, code)));
    if (clash) throw new UserError(`Group account ${code} already exists. Map to it instead.`);

    const { DEFAULT_RATE_TYPE } = await import("@/lib/coa-template");
    const groupAccountId = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(groupAccounts)
        .values({
          orgId: current.orgId,
          code,
          name,
          type: input.type,
          rateType: DEFAULT_RATE_TYPE[input.type],
          isIntercompany: Boolean(input.isIntercompany),
        })
        .returning({ id: groupAccounts.id });
      await tx
        .update(entityAccounts)
        .set({
          groupAccountId: created.id,
          mappingSource: "manual",
          mappedBy: current.id,
          mappedAt: new Date(),
        })
        .where(eq(entityAccounts.id, entityAccountId));
      await writeAudit(
        current,
        {
          action: "account.created",
          targetType: "group_account",
          targetId: created.id,
          details: { code, name, type: input.type, mappedFrom: `${entity.code}:${local.code}` },
        },
        tx,
      );
      await writeAudit(
        current,
        {
          action: "mapping.changed",
          targetType: "entity_account",
          targetId: entityAccountId,
          details: { code: `${entity.code}:${local.code}`, to: created.id, createdGroup: true },
        },
        tx,
      );
      return created.id;
    });

    revalidatePath(`/trial-balances/${tbId}`);
    revalidatePath("/accounts");
    revalidatePath("/account-mapping");
    return { groupAccountId };
  }, "Group account created and mapped");
}

export type AiMapSuggestion = {
  entityAccountId: string;
  entityCode: string;
  entityName: string;
  groupAccountId: string;
  groupCode: string;
  groupName: string;
  confidence: number;
  reason: string;
  source: "heuristic" | "ai";
};

/** Suggests mappings for unmapped accounts (LLM if OPENAI_API_KEY is set, else heuristics). */
export async function suggestAiMappings(tbId: string): Promise<ActionResult<{ suggestions: AiMapSuggestion[]; engine: string }>> {
  return runAction(async () => {
    const current = await requireAction("tb.map");
    const { entity } = await loadEditableTb(current, tbId);

    const unmapped = await db
      .select({ id: entityAccounts.id, code: entityAccounts.code, name: entityAccounts.name })
      .from(entityAccounts)
      .innerJoin(trialBalanceLines, eq(trialBalanceLines.entityAccountId, entityAccounts.id))
      .where(and(eq(trialBalanceLines.trialBalanceId, tbId), isNull(entityAccounts.groupAccountId)));
    const unique = [...new Map(unmapped.map((u) => [u.id, u])).values()];
    if (!unique.length) throw new UserError("All accounts on this trial balance are already mapped.");

    const chart = await db
      .select({
        id: groupAccounts.id,
        code: groupAccounts.code,
        name: groupAccounts.name,
        type: groupAccounts.type,
        isIntercompany: groupAccounts.isIntercompany,
      })
      .from(groupAccounts)
      .where(eq(groupAccounts.orgId, current.orgId));
    if (!chart.length) throw new UserError("The group chart of accounts is empty.");

    const { suggestMappings } = await import("@/lib/ai/mapping");
    const { suggestions, engine } = await suggestMappings(unique, chart);
    if (!suggestions.length) throw new UserError("No confident mapping suggestions. Map the accounts manually.");

    const byEntity = new Map(unique.map((u) => [u.id, u]));
    const byGroup = new Map(chart.map((g) => [g.id, g]));
    const payload: AiMapSuggestion[] = suggestions
      .map((s) => {
        const e = byEntity.get(s.entityAccountId)!;
        const g = byGroup.get(s.groupAccountId)!;
        return {
          entityAccountId: s.entityAccountId,
          entityCode: e.code,
          entityName: e.name,
          groupAccountId: s.groupAccountId,
          groupCode: g.code,
          groupName: g.name,
          confidence: s.confidence,
          reason: s.reason,
          source: s.source,
        };
      })
      .sort((a, b) => b.confidence - a.confidence);

    await writeAudit(current, {
      action: "mapping.ai_suggested",
      targetType: "trial_balance",
      targetId: tbId,
      details: { code: entity.code, engine, count: payload.length },
    });

    return { suggestions: payload, engine };
  });
}

/** Applies selected AI/heuristic suggestions. User must confirm; nothing is auto-applied. */
export async function applyAiMappings(
  tbId: string,
  mappings: { entityAccountId: string; groupAccountId: string }[],
): Promise<ActionResult<number>> {
  return runAction(async () => {
    const current = await requireAction("tb.map");
    const { entity } = await loadEditableTb(current, tbId);
    if (!mappings.length) throw new UserError("Select at least one suggestion to apply.");

    const chartIds = new Set(
      (
        await db
          .select({ id: groupAccounts.id })
          .from(groupAccounts)
          .where(eq(groupAccounts.orgId, current.orgId))
      ).map((g) => g.id),
    );

    let applied = 0;
    await db.transaction(async (tx) => {
      for (const m of mappings) {
        if (!chartIds.has(m.groupAccountId)) continue;
        const updated = await tx
          .update(entityAccounts)
          .set({
            groupAccountId: m.groupAccountId,
            mappingSource: "ai",
            mappedBy: current.id,
            mappedAt: new Date(),
          })
          .where(
            and(
              eq(entityAccounts.id, m.entityAccountId),
              eq(entityAccounts.entityId, entity.id),
              isNull(entityAccounts.groupAccountId),
            ),
          )
          .returning({ id: entityAccounts.id });
        if (updated.length) applied++;
      }
      await writeAudit(
        current,
        {
          action: "mapping.ai_applied",
          targetType: "trial_balance",
          targetId: tbId,
          details: { code: entity.code, count: applied },
        },
        tx,
      );
    });
    if (!applied) throw new UserError("No suggestions could be applied. They may already be mapped.");
    revalidatePath(`/trial-balances/${tbId}`);
    return applied;
  }, "AI suggestions applied");
}

/** Maps every unmapped account whose code exactly matches a group account code. */
export async function autoMapByCode(tbId: string): Promise<ActionResult<number>> {
  return runAction(async () => {
    const current = await requireAction("tb.map");
    const { entity } = await loadEditableTb(current, tbId);

    const unmapped = await db
      .select({ id: entityAccounts.id, code: entityAccounts.code })
      .from(entityAccounts)
      .innerJoin(trialBalanceLines, eq(trialBalanceLines.entityAccountId, entityAccounts.id))
      .where(and(eq(trialBalanceLines.trialBalanceId, tbId), isNull(entityAccounts.groupAccountId)));
    const groups = await db
      .select({ id: groupAccounts.id, code: groupAccounts.code })
      .from(groupAccounts)
      .where(eq(groupAccounts.orgId, current.orgId));
    const byCode = new Map(groups.map((g) => [g.code, g.id]));

    const matches = [...new Map(unmapped.map((u) => [u.id, u])).values()].filter((u) => byCode.has(u.code));
    if (!matches.length) throw new UserError("No unmapped account codes match the group chart.");

    await db.transaction(async (tx) => {
      for (const m of matches) {
        await tx
          .update(entityAccounts)
          .set({ groupAccountId: byCode.get(m.code)!, mappingSource: "manual", mappedBy: current.id, mappedAt: new Date() })
          .where(eq(entityAccounts.id, m.id));
      }
      await writeAudit(
        current,
        { action: "mapping.auto_by_code", targetType: "trial_balance", targetId: tbId, details: { code: entity.code, count: matches.length } },
        tx,
      );
    });
    revalidatePath(`/trial-balances/${tbId}`);
    return matches.length;
  }, "Accounts mapped by matching code");
}

export async function setLinePartner(tbId: string, lineId: string, partnerId: string | null): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("tb.map");
    const { entity } = await loadEditableTb(current, tbId);
    if (partnerId === entity.id) throw new UserError("An entity cannot be its own intercompany partner.");
    if (partnerId) {
      const [p] = await db
        .select({ id: entities.id })
        .from(entities)
        .where(and(eq(entities.id, partnerId), eq(entities.orgId, current.orgId)));
      if (!p) throw new UserError("Partner entity not found.");
    }
    const updated = await db
      .update(trialBalanceLines)
      .set({ counterpartyEntityId: partnerId })
      .where(and(eq(trialBalanceLines.id, lineId), eq(trialBalanceLines.trialBalanceId, tbId)))
      .returning({ id: trialBalanceLines.id });
    if (!updated.length) throw new UserError("Line not found.");
    await writeAudit(current, {
      action: "tb.partner_changed",
      targetType: "trial_balance_line",
      targetId: lineId,
      details: { code: entity.code, partnerId },
    });
    revalidatePath(`/trial-balances/${tbId}`);
  });
}

/** Edit amounts / account labels on an uploaded TB without re-uploading the Excel file. */
export async function updateTbLine(
  tbId: string,
  lineId: string,
  input: { code?: string; name?: string; debit?: string; credit?: string },
): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireTbEdit();
    const { entity, tb } = await loadEditableTb(current, tbId);

    const [line] = await db
      .select({
        id: trialBalanceLines.id,
        entityAccountId: trialBalanceLines.entityAccountId,
        code: entityAccounts.code,
        name: entityAccounts.name,
      })
      .from(trialBalanceLines)
      .innerJoin(entityAccounts, eq(entityAccounts.id, trialBalanceLines.entityAccountId))
      .where(and(eq(trialBalanceLines.id, lineId), eq(trialBalanceLines.trialBalanceId, tbId)));
    if (!line) throw new UserError("Line not found.");

    const debit =
      input.debit !== undefined
        ? parseAmount(input.debit === "" ? "0" : input.debit) ?? new Decimal(0)
        : undefined;
    const credit =
      input.credit !== undefined
        ? parseAmount(input.credit === "" ? "0" : input.credit) ?? new Decimal(0)
        : undefined;
    if (debit?.isNeg() || credit?.isNeg()) throw new UserError("Amounts cannot be negative.");

    const nextCode = input.code !== undefined ? input.code.trim() : line.code;
    const nextName = input.name !== undefined ? input.name.trim() || nextCode : line.name;
    if (!nextCode) throw new UserError("Account code is required.");

    await db.transaction(async (tx) => {
      let accountId = line.entityAccountId;
      if (nextCode !== line.code) {
        const [existing] = await tx
          .select({ id: entityAccounts.id })
          .from(entityAccounts)
          .where(and(eq(entityAccounts.entityId, entity.id), eq(entityAccounts.code, nextCode)));
        if (existing) {
          accountId = existing.id;
          await tx
            .update(entityAccounts)
            .set({ name: nextName })
            .where(eq(entityAccounts.id, existing.id));
        } else {
          const [created] = await tx
            .insert(entityAccounts)
            .values({ entityId: entity.id, code: nextCode, name: nextName })
            .returning({ id: entityAccounts.id });
          accountId = created.id;
        }
      } else if (nextName !== line.name) {
        await tx.update(entityAccounts).set({ name: nextName }).where(eq(entityAccounts.id, accountId));
      }

      await tx
        .update(trialBalanceLines)
        .set({
          entityAccountId: accountId,
          ...(debit !== undefined ? { debit: toMoneyString(debit) } : {}),
          ...(credit !== undefined ? { credit: toMoneyString(credit) } : {}),
        })
        .where(eq(trialBalanceLines.id, lineId));

      await tx.update(trialBalances).set({ updatedAt: new Date() }).where(eq(trialBalances.id, tb.id));
      await writeAudit(
        current,
        {
          action: "tb.line_edited",
          targetType: "trial_balance_line",
          targetId: lineId,
          details: { code: nextCode, entity: entity.code },
        },
        tx,
      );
    });

    revalidatePath(`/trial-balances/${tbId}`);
    revalidatePath("/trial-balances");
  }, "Line updated");
}

export async function addTbLine(
  tbId: string,
  input: { code: string; name: string; debit?: string; credit?: string },
): Promise<ActionResult<string>> {
  return runAction(async () => {
    const current = await requireTbEdit();
    const { entity, tb } = await loadEditableTb(current, tbId);
    const code = z.string().trim().min(1).max(64).parse(input.code);
    const name = z.string().trim().min(1).max(200).parse(input.name || code);
    const debit = parseAmount(input.debit || "0") ?? new Decimal(0);
    const credit = parseAmount(input.credit || "0") ?? new Decimal(0);
    if (debit.isNeg() || credit.isNeg()) throw new UserError("Amounts cannot be negative.");

    const lineId = await db.transaction(async (tx) => {
      await tx
        .insert(entityAccounts)
        .values({ entityId: entity.id, code, name })
        .onConflictDoUpdate({
          target: [entityAccounts.entityId, entityAccounts.code],
          set: { name },
        });
      const [account] = await tx
        .select({ id: entityAccounts.id })
        .from(entityAccounts)
        .where(and(eq(entityAccounts.entityId, entity.id), eq(entityAccounts.code, code)));
      const [created] = await tx
        .insert(trialBalanceLines)
        .values({
          trialBalanceId: tb.id,
          entityAccountId: account!.id,
          debit: toMoneyString(debit),
          credit: toMoneyString(credit),
        })
        .returning({ id: trialBalanceLines.id });
      await tx.update(trialBalances).set({ updatedAt: new Date() }).where(eq(trialBalances.id, tb.id));
      await writeAudit(
        current,
        {
          action: "tb.line_added",
          targetType: "trial_balance_line",
          targetId: created.id,
          details: { code, entity: entity.code },
        },
        tx,
      );
      return created.id;
    });

    revalidatePath(`/trial-balances/${tbId}`);
    return lineId;
  }, "Line added");
}

export async function deleteTbLine(tbId: string, lineId: string): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireTbEdit();
    const { entity, tb } = await loadEditableTb(current, tbId);
    const deleted = await db
      .delete(trialBalanceLines)
      .where(and(eq(trialBalanceLines.id, lineId), eq(trialBalanceLines.trialBalanceId, tbId)))
      .returning({ id: trialBalanceLines.id });
    if (!deleted.length) throw new UserError("Line not found.");
    await db.update(trialBalances).set({ updatedAt: new Date() }).where(eq(trialBalances.id, tb.id));
    await writeAudit(current, {
      action: "tb.line_deleted",
      targetType: "trial_balance_line",
      targetId: lineId,
      details: { entity: entity.code },
    });
    revalidatePath(`/trial-balances/${tbId}`);
    revalidatePath("/trial-balances");
  }, "Line removed");
}

export async function submitTrialBalance(tbId: string): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("tb.submit");
    const { tb, entity } = await loadEditableTb(current, tbId);

    const [stats] = await db
      .select({
        lines: sql<number>`count(*)`.mapWith(Number),
        unmapped: sql<number>`count(*) filter (where ${entityAccounts.groupAccountId} is null)`.mapWith(Number),
        dr: sql<string>`coalesce(sum(${trialBalanceLines.debit}), 0)`,
        cr: sql<string>`coalesce(sum(${trialBalanceLines.credit}), 0)`,
      })
      .from(trialBalanceLines)
      .innerJoin(entityAccounts, eq(entityAccounts.id, trialBalanceLines.entityAccountId))
      .where(eq(trialBalanceLines.trialBalanceId, tbId));

    if (!stats.lines) throw new UserError("The trial balance has no lines.");
    if (stats.unmapped) throw new UserError(`Map all accounts first. ${stats.unmapped} account(s) are unmapped.`);
    if (new Decimal(stats.dr).minus(stats.cr).abs().gt(0.01)) throw new UserError("The trial balance does not balance.");

    await db.transaction(async (tx) => {
      await tx
        .update(trialBalances)
        .set({ status: "submitted", submittedBy: current.id, submittedAt: new Date(), reviewComment: null })
        .where(eq(trialBalances.id, tb.id));
      await writeAudit(current, { action: "tb.submitted", targetType: "trial_balance", targetId: tb.id, details: { code: entity.code } }, tx);
    });
    revalidatePath(`/trial-balances/${tbId}`);
    revalidatePath("/trial-balances");
  }, "Submitted for review");
}

const reviewSchema = z
  .object({
    decision: z.enum(["approve", "reject"]),
    comment: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.decision === "approve" || (v.comment && v.comment.length >= 3), {
    message: "Give a reason when rejecting.",
  });

export async function reviewTrialBalance(
  tbId: string,
  decision: "approve" | "reject",
  comment?: string,
): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("tb.review");
    const input = reviewSchema.parse({ decision, comment });

    const [row] = await db
      .select({ tb: trialBalances, entity: entities })
      .from(trialBalances)
      .innerJoin(entities, eq(entities.id, trialBalances.entityId))
      .where(and(eq(trialBalances.id, tbId), eq(entities.orgId, current.orgId)));
    if (!row) throw new UserError("Trial balance not found.");
    await assertPeriodOpen(current.orgId, row.tb.periodId);
    if (row.tb.status !== "submitted") throw new UserError("Only submitted trial balances can be reviewed.");
    if (
      !canBypassSoD(current.role) &&
      (row.tb.submittedBy === current.id || row.tb.uploadedBy === current.id)
    ) {
      throw new UserError("Segregation of duties: you cannot review a trial balance you prepared.");
    }

    await db.transaction(async (tx) => {
      await tx
        .update(trialBalances)
        .set({
          status: input.decision === "approve" ? "approved" : "rejected",
          reviewedBy: current.id,
          reviewedAt: new Date(),
          reviewComment: input.comment || null,
        })
        .where(eq(trialBalances.id, tbId));
      await writeAudit(
        current,
        {
          action: input.decision === "approve" ? "tb.approved" : "tb.rejected",
          targetType: "trial_balance",
          targetId: tbId,
          details: { code: row.entity.code, comment: input.comment || null },
        },
        tx,
      );
    });
    revalidatePath(`/trial-balances/${tbId}`);
    revalidatePath("/trial-balances");
  }, decision === "approve" ? "Trial balance approved" : "Trial balance rejected");
}

export async function reopenTrialBalance(tbId: string, reason: string): Promise<ActionResult> {
  return runAction(async () => {
    const current = await requireAction("tb.review");
    const why = z.string().trim().min(3, "Give a reason for reopening.").parse(reason);
    const [row] = await db
      .select({ tb: trialBalances, entity: entities })
      .from(trialBalances)
      .innerJoin(entities, eq(entities.id, trialBalances.entityId))
      .where(and(eq(trialBalances.id, tbId), eq(entities.orgId, current.orgId)));
    if (!row) throw new UserError("Trial balance not found.");
    await assertPeriodOpen(current.orgId, row.tb.periodId);
    if (row.tb.status !== "approved" && row.tb.status !== "submitted") {
      throw new UserError("Only submitted or approved trial balances can be reopened.");
    }

    await db.transaction(async (tx) => {
      await tx
        .update(trialBalances)
        .set({ status: "rejected", reviewedBy: current.id, reviewedAt: new Date(), reviewComment: `Reopened: ${why}` })
        .where(eq(trialBalances.id, tbId));
      await writeAudit(current, { action: "tb.reopened", targetType: "trial_balance", targetId: tbId, details: { code: row.entity.code, reason: why } }, tx);
    });
    revalidatePath(`/trial-balances/${tbId}`);
    revalidatePath("/trial-balances");
  }, "Trial balance reopened");
}
