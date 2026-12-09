import "server-only";
import Decimal from "decimal.js";
import { and, desc, eq, isNotNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  consolidationLines,
  consolidationRuns,
  entities,
  entityAccounts,
  fxRates,
  groupAccounts,
  trialBalanceLines,
  trialBalances,
} from "@/db/schema";

const ZERO = new Decimal(0);

export type IcBalanceRow = {
  lineId: string;
  tbId: string;
  tbStatus: string;
  entityId: string;
  entityCode: string;
  entityName: string;
  currency: string;
  accountCode: string;
  accountName: string;
  groupCode: string | null;
  groupName: string | null;
  groupIsIc: boolean;
  groupType: string | null;
  partnerId: string | null;
  partnerCode: string | null;
  debit: string;
  credit: string;
  net: Decimal;
  translated: Decimal;
};

export type IcPairSummary = {
  key: string;
  entityA: string;
  entityB: string;
  kind: "balance_sheet" | "profit_and_loss";
  sideA: Decimal;
  sideB: Decimal;
  difference: Decimal;
  matched: boolean;
  lineCount: number;
};

export type IcRunBreak = {
  note: string | null;
  amount: string;
  accountCode: string | null;
  accountName: string | null;
};

/** Collect IC TB lines + pair matches + latest consolidation elimination breaks. */
export async function getIntercompanyWorkspace(orgId: string, periodId: string, presentationCurrency: string) {
  const partner = alias(entities, "partner");

  const rows = await db
    .select({
      lineId: trialBalanceLines.id,
      tbId: trialBalances.id,
      tbStatus: trialBalances.status,
      entityId: entities.id,
      entityCode: entities.code,
      entityName: entities.name,
      currency: entities.functionalCurrency,
      accountCode: entityAccounts.code,
      accountName: entityAccounts.name,
      groupCode: groupAccounts.code,
      groupName: groupAccounts.name,
      groupIsIc: groupAccounts.isIntercompany,
      groupType: groupAccounts.type,
      partnerId: trialBalanceLines.counterpartyEntityId,
      partnerCode: partner.code,
      debit: trialBalanceLines.debit,
      credit: trialBalanceLines.credit,
    })
    .from(trialBalanceLines)
    .innerJoin(trialBalances, eq(trialBalances.id, trialBalanceLines.trialBalanceId))
    .innerJoin(entities, eq(entities.id, trialBalances.entityId))
    .innerJoin(entityAccounts, eq(entityAccounts.id, trialBalanceLines.entityAccountId))
    .leftJoin(groupAccounts, eq(groupAccounts.id, entityAccounts.groupAccountId))
    .leftJoin(partner, eq(partner.id, trialBalanceLines.counterpartyEntityId))
    .where(
      and(
        eq(trialBalances.periodId, periodId),
        eq(entities.orgId, orgId),
        or(eq(groupAccounts.isIntercompany, true), isNotNull(trialBalanceLines.counterpartyEntityId)),
      ),
    );

  const rates = await db.select().from(fxRates).where(eq(fxRates.periodId, periodId));
  const rateByCcy = new Map(rates.map((r) => [r.currency, r]));

  const balances: IcBalanceRow[] = rows.map((r) => {
    const net = new Decimal(r.debit).minus(r.credit);
    let translated = net;
    if (r.currency !== presentationCurrency) {
      const fx = rateByCcy.get(r.currency);
      if (fx) {
        const rateStr =
          r.groupType === "revenue" || r.groupType === "expense"
            ? fx.average
            : r.groupType === "equity"
              ? fx.historical
              : fx.closing;
        translated = net.times(rateStr);
      }
    }
    return {
      lineId: r.lineId,
      tbId: r.tbId,
      tbStatus: r.tbStatus,
      entityId: r.entityId,
      entityCode: r.entityCode,
      entityName: r.entityName,
      currency: r.currency,
      accountCode: r.accountCode,
      accountName: r.accountName,
      groupCode: r.groupCode,
      groupName: r.groupName,
      groupIsIc: Boolean(r.groupIsIc),
      groupType: r.groupType,
      partnerId: r.partnerId,
      partnerCode: r.partnerCode,
      debit: r.debit,
      credit: r.credit,
      net,
      translated,
    };
  });

  const missingPartner = balances.filter((b) => b.groupIsIc && !b.partnerId);
  const withPartner = balances.filter((b) => b.partnerId);
  const codeOf = (id: string) =>
    balances.find((b) => b.entityId === id)?.entityCode ??
    balances.find((b) => b.partnerId === id)?.partnerCode ??
    id;

  const pairs = new Map<string, IcPairSummary>();
  for (const b of withPartner) {
    const kind: "balance_sheet" | "profit_and_loss" =
      b.groupType === "revenue" || b.groupType === "expense" ? "profit_and_loss" : "balance_sheet";
    const [entityA, entityB] = [b.entityId, b.partnerId!].sort((x, y) => codeOf(x).localeCompare(codeOf(y)));
    const key = `${entityA}|${entityB}|${kind}`;
    const pair =
      pairs.get(key) ??
      ({
        key,
        entityA: codeOf(entityA),
        entityB: codeOf(entityB),
        kind,
        sideA: ZERO,
        sideB: ZERO,
        difference: ZERO,
        matched: true,
        lineCount: 0,
      } satisfies IcPairSummary);

    if (b.entityId === entityA) pair.sideA = pair.sideA.plus(b.translated);
    else pair.sideB = pair.sideB.plus(b.translated);
    pair.lineCount += 1;
    pairs.set(key, pair);
  }

  const pairList = [...pairs.values()]
    .map((p) => {
      const difference = p.sideA.plus(p.sideB);
      return { ...p, difference, matched: difference.abs().lte(0.01) };
    })
    .sort((a, b) => a.entityA.localeCompare(b.entityA) || a.entityB.localeCompare(b.entityB));

  const [run] = await db
    .select()
    .from(consolidationRuns)
    .where(and(eq(consolidationRuns.orgId, orgId), eq(consolidationRuns.periodId, periodId)))
    .orderBy(desc(consolidationRuns.createdAt))
    .limit(1);

  let runBreaks: IcRunBreak[] = [];
  let runEliminations = 0;
  if (run) {
    const elim = await db
      .select({
        amount: consolidationLines.amount,
        note: consolidationLines.note,
        accountCode: groupAccounts.code,
        accountName: groupAccounts.name,
        sourceType: consolidationLines.sourceType,
      })
      .from(consolidationLines)
      .leftJoin(groupAccounts, eq(groupAccounts.id, consolidationLines.groupAccountId))
      .where(and(eq(consolidationLines.runId, run.id), eq(consolidationLines.stage, "intercompany_elimination")));

    runEliminations = elim.filter((e) => e.sourceType === "tb_line").length;
    runBreaks = elim
      .filter((e) => e.sourceType === "pair")
      .map((e) => ({
        note: e.note,
        amount: e.amount,
        accountCode: e.accountCode,
        accountName: e.accountName,
      }));
  }

  return {
    balances: balances.sort((a, b) => a.entityCode.localeCompare(b.entityCode) || a.accountCode.localeCompare(b.accountCode)),
    missingPartner,
    pairs: pairList,
    run: run
      ? {
          id: run.id,
          createdAt: run.createdAt,
          preview: run.preview,
          warnings: (run.warnings ?? []).filter((w) => /intercompany|partner|IC|break/i.test(w)),
          eliminations: runEliminations,
          breaks: runBreaks,
        }
      : null,
  };
}
