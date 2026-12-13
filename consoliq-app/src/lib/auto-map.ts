import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { entityAccounts, groupAccounts, trialBalanceLines, type Role } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { matchScore } from "@/lib/account-match";

export type AutoMapResult = {
  mapped: number;
  unmapped: number;
  unmappedAccounts: { id: string; code: string; name: string }[];
};

function normCode(code: string) {
  return code.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Auto-maps TB local accounts onto the group chart: exact code, then strong name match. */
export async function autoMapTrialBalanceAccounts(opts: {
  orgId: string;
  tbId: string;
  actor: { id: string; email: string; role: Role; orgId: string };
  /** Apply heuristic name matches at or above this confidence (0–1). Default 0.7. */
  minConfidence?: number;
  entityCode?: string;
}): Promise<AutoMapResult> {
  const minConfidence = opts.minConfidence ?? 0.7;

  const locals = await db
    .select({
      id: entityAccounts.id,
      code: entityAccounts.code,
      name: entityAccounts.name,
      groupAccountId: entityAccounts.groupAccountId,
    })
    .from(entityAccounts)
    .innerJoin(trialBalanceLines, eq(trialBalanceLines.entityAccountId, entityAccounts.id))
    .where(eq(trialBalanceLines.trialBalanceId, opts.tbId));

  const unique = [...new Map(locals.map((l) => [l.id, l])).values()];
  const unmapped = unique.filter((l) => !l.groupAccountId);
  if (!unmapped.length) {
    return { mapped: 0, unmapped: 0, unmappedAccounts: [] };
  }

  const chart = await db
    .select({
      id: groupAccounts.id,
      code: groupAccounts.code,
      name: groupAccounts.name,
    })
    .from(groupAccounts)
    .where(eq(groupAccounts.orgId, opts.orgId));

  if (!chart.length) {
    return {
      mapped: 0,
      unmapped: unmapped.length,
      unmappedAccounts: unmapped.map((u) => ({ id: u.id, code: u.code, name: u.name })),
    };
  }

  const byNormCode = new Map(chart.map((g) => [normCode(g.code), g]));
  const assignments: { entityAccountId: string; groupAccountId: string; source: "manual" | "ai" }[] = [];
  const usedLocal = new Set<string>();

  for (const local of unmapped) {
    const exact = byNormCode.get(normCode(local.code));
    if (exact) {
      assignments.push({ entityAccountId: local.id, groupAccountId: exact.id, source: "manual" });
      usedLocal.add(local.id);
    }
  }

  for (const local of unmapped) {
    if (usedLocal.has(local.id)) continue;
    let best: { id: string; confidence: number } | null = null;
    for (const g of chart) {
      const s = matchScore(local, g);
      if (s.confidence >= minConfidence && (!best || s.confidence > best.confidence)) {
        best = { id: g.id, confidence: s.confidence };
      }
    }
    if (best) {
      assignments.push({ entityAccountId: local.id, groupAccountId: best.id, source: "ai" });
      usedLocal.add(local.id);
    }
  }

  if (assignments.length) {
    await db.transaction(async (tx: Tx) => {
      for (const a of assignments) {
        await tx
          .update(entityAccounts)
          .set({
            groupAccountId: a.groupAccountId,
            mappingSource: a.source,
            mappedBy: opts.actor.id,
            mappedAt: new Date(),
          })
          .where(and(eq(entityAccounts.id, a.entityAccountId), isNull(entityAccounts.groupAccountId)));
      }
      await writeAudit(
        opts.actor,
        {
          action: "mapping.auto_on_ingest",
          targetType: "trial_balance",
          targetId: opts.tbId,
          details: {
            code: opts.entityCode,
            count: assignments.length,
            byCode: assignments.filter((a) => a.source === "manual").length,
            byName: assignments.filter((a) => a.source === "ai").length,
          },
        },
        tx,
      );
    });
  }

  const still = await db
    .select({
      id: entityAccounts.id,
      code: entityAccounts.code,
      name: entityAccounts.name,
    })
    .from(entityAccounts)
    .innerJoin(trialBalanceLines, eq(trialBalanceLines.entityAccountId, entityAccounts.id))
    .where(and(eq(trialBalanceLines.trialBalanceId, opts.tbId), isNull(entityAccounts.groupAccountId)));

  const unmappedAccounts = [...new Map(still.map((u) => [u.id, u])).values()];
  return {
    mapped: assignments.length,
    unmapped: unmappedAccounts.length,
    unmappedAccounts,
  };
}
