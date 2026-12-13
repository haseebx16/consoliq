import "server-only";
import Decimal from "decimal.js";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  consolidationLines,
  consolidationRuns,
  entities,
  groupAccounts,
  journalLines,
  journals,
  periods,
  trialBalanceLines,
  trialBalances,
} from "@/db/schema";

export type ReportAccount = {
  accountId: string;
  code: string;
  name: string;
  type: "asset" | "liability" | "equity" | "revenue" | "expense";
  category: string | null;
  amount: Decimal;
};

export type ReportBundle = {
  run: typeof consolidationRuns.$inferSelect;
  accounts: ReportAccount[];
  presentationCurrency: string;
};

export async function getLatestReport(
  orgId: string,
  periodId: string,
  presentationCurrency: string,
): Promise<ReportBundle | null> {
  const [run] = await db
    .select()
    .from(consolidationRuns)
    .where(and(eq(consolidationRuns.orgId, orgId), eq(consolidationRuns.periodId, periodId)))
    .orderBy(desc(consolidationRuns.createdAt))
    .limit(1);
  if (!run) return null;

  const lines = await db
    .select({
      accountId: consolidationLines.groupAccountId,
      amount: consolidationLines.amount,
      code: groupAccounts.code,
      name: groupAccounts.name,
      type: groupAccounts.type,
      category: groupAccounts.category,
    })
    .from(consolidationLines)
    .innerJoin(groupAccounts, eq(groupAccounts.id, consolidationLines.groupAccountId))
    .where(eq(consolidationLines.runId, run.id));

  const byAccount = new Map<string, ReportAccount>();
  for (const l of lines) {
    const amt = new Decimal(l.amount);
    const prev = byAccount.get(l.accountId);
    if (prev) prev.amount = prev.amount.plus(amt);
    else {
      byAccount.set(l.accountId, {
        accountId: l.accountId,
        code: l.code,
        name: l.name,
        type: l.type,
        category: l.category,
        amount: amt,
      });
    }
  }

  return {
    run,
    accounts: [...byAccount.values()]
      .filter((a) => !a.amount.isZero())
      .sort((a, b) => a.code.localeCompare(b.code)),
    presentationCurrency,
  };
}

export type DrillLine = {
  id: string;
  stage: string;
  amount: string;
  localAmount: string | null;
  rate: string | null;
  note: string | null;
  entityCode: string | null;
  entityName: string | null;
  sourceType: string | null;
  sourceId: string | null;
  sourceDetail: string | null;
};

export async function getAccountDrilldown(
  orgId: string,
  runId: string,
  accountId: string,
): Promise<{
  account: { id: string; code: string; name: string; type: string };
  run: typeof consolidationRuns.$inferSelect;
  lines: DrillLine[];
  total: Decimal;
} | null> {
  const [run] = await db
    .select()
    .from(consolidationRuns)
    .where(and(eq(consolidationRuns.id, runId), eq(consolidationRuns.orgId, orgId)));
  if (!run) return null;

  const [account] = await db
    .select({
      id: groupAccounts.id,
      code: groupAccounts.code,
      name: groupAccounts.name,
      type: groupAccounts.type,
    })
    .from(groupAccounts)
    .where(and(eq(groupAccounts.id, accountId), eq(groupAccounts.orgId, orgId)));
  if (!account) return null;

  const raw = await db
    .select({
      id: consolidationLines.id,
      stage: consolidationLines.stage,
      amount: consolidationLines.amount,
      localAmount: consolidationLines.localAmount,
      rate: consolidationLines.rate,
      note: consolidationLines.note,
      sourceType: consolidationLines.sourceType,
      sourceId: consolidationLines.sourceId,
      entityCode: entities.code,
      entityName: entities.name,
    })
    .from(consolidationLines)
    .leftJoin(entities, eq(entities.id, consolidationLines.entityId))
    .where(and(eq(consolidationLines.runId, runId), eq(consolidationLines.groupAccountId, accountId)))
    .orderBy(asc(consolidationLines.stage), asc(entities.code));

  const tbSourceIds = raw.filter((r) => r.sourceType === "tb_line" && r.sourceId).map((r) => r.sourceId!);
  const journalSourceIds = raw
    .filter((r) => r.sourceType === "journal_line" && r.sourceId)
    .map((r) => r.sourceId!);

  const tbDetails = new Map<string, string>();
  if (tbSourceIds.length) {
    const rows = await db
      .select({
        id: trialBalanceLines.id,
        debit: trialBalanceLines.debit,
        credit: trialBalanceLines.credit,
        sourceRow: trialBalanceLines.sourceRow,
        fileName: trialBalances.fileName,
        entityCode: entities.code,
      })
      .from(trialBalanceLines)
      .innerJoin(trialBalances, eq(trialBalances.id, trialBalanceLines.trialBalanceId))
      .innerJoin(entities, eq(entities.id, trialBalances.entityId))
      .where(inArray(trialBalanceLines.id, tbSourceIds));
    for (const r of rows) {
      const net = new Decimal(r.debit).minus(r.credit);
      tbDetails.set(
        r.id,
        `${r.entityCode} TB${r.fileName ? ` · ${r.fileName}` : ""}${r.sourceRow ? ` · row ${r.sourceRow}` : ""} · local ${net.toFixed(2)}`,
      );
    }
  }

  const journalDetails = new Map<string, string>();
  if (journalSourceIds.length) {
    const rows = await db
      .select({
        id: journalLines.id,
        number: journals.number,
        description: journals.description,
        memo: journalLines.memo,
      })
      .from(journalLines)
      .innerJoin(journals, eq(journals.id, journalLines.journalId))
      .where(inArray(journalLines.id, journalSourceIds));
    for (const r of rows) {
      journalDetails.set(
        r.id,
        `GJ-${String(r.number).padStart(4, "0")} · ${r.description}${r.memo ? ` · ${r.memo}` : ""}`,
      );
    }
  }

  const lines: DrillLine[] = raw.map((r) => ({
    id: r.id,
    stage: r.stage,
    amount: r.amount,
    localAmount: r.localAmount,
    rate: r.rate,
    note: r.note,
    entityCode: r.entityCode,
    entityName: r.entityName,
    sourceType: r.sourceType,
    sourceId: r.sourceId,
    sourceDetail:
      r.sourceType === "tb_line" && r.sourceId
        ? (tbDetails.get(r.sourceId) ?? "Trial balance line")
        : r.sourceType === "journal_line" && r.sourceId
          ? (journalDetails.get(r.sourceId) ?? "Journal line")
          : r.sourceType === "entity"
            ? `Entity calculation · ${r.entityCode ?? ""}`
            : r.sourceType === "pair"
              ? "Intercompany pair difference"
              : null,
  }));

  const total = lines.reduce((s, l) => s.plus(l.amount), new Decimal(0));
  return { account, run, lines, total };
}

export const STAGE_LABELS: Record<string, string> = {
  translated: "Entity balance (translated)",
  translation_difference: "Translation difference (OCI)",
  intercompany_elimination: "Intercompany elimination",
  investment_elimination: "Investment elimination",
  minority_interest: "Non-controlling interest",
  adjustment: "Group adjustment",
  local: "Local",
};

export type ReconEntityCol = {
  id: string;
  code: string;
  name: string;
  currency: string;
};

export type ReconRow = {
  accountId: string;
  code: string;
  name: string;
  type: ReportAccount["type"];
  category: string | null;
  /** Per-entity translated balances (stage = translated). */
  byEntity: Record<string, Decimal>;
  companyTotal: Decimal;
  intercompany: Decimal;
  nci: Decimal;
  fxDifference: Decimal;
  otherAdjustments: Decimal;
  consolidated: Decimal;
};

export type ReconciliationMatrix = {
  run: typeof consolidationRuns.$inferSelect;
  entities: ReconEntityCol[];
  rows: ReconRow[];
  presentationCurrency: string;
};

/** Client deliverable: company | IC | FX | other adj | consolidated. */
export async function getReconciliationMatrix(
  orgId: string,
  periodId: string,
  presentationCurrency: string,
): Promise<ReconciliationMatrix | null> {
  const [run] = await db
    .select()
    .from(consolidationRuns)
    .where(and(eq(consolidationRuns.orgId, orgId), eq(consolidationRuns.periodId, periodId)))
    .orderBy(desc(consolidationRuns.createdAt))
    .limit(1);
  if (!run) return null;

  const entityRows = await db
    .select({
      id: entities.id,
      code: entities.code,
      name: entities.name,
      currency: entities.functionalCurrency,
    })
    .from(entities)
    .where(and(eq(entities.orgId, orgId), eq(entities.active, true)))
    .orderBy(asc(entities.code));

  const lines = await db
    .select({
      accountId: consolidationLines.groupAccountId,
      amount: consolidationLines.amount,
      stage: consolidationLines.stage,
      entityId: consolidationLines.entityId,
      code: groupAccounts.code,
      name: groupAccounts.name,
      type: groupAccounts.type,
      category: groupAccounts.category,
    })
    .from(consolidationLines)
    .innerJoin(groupAccounts, eq(groupAccounts.id, consolidationLines.groupAccountId))
    .where(eq(consolidationLines.runId, run.id));

  const map = new Map<string, ReconRow>();
  for (const l of lines) {
    let row = map.get(l.accountId);
    if (!row) {
      row = {
        accountId: l.accountId,
        code: l.code,
        name: l.name,
        type: l.type,
        category: l.category,
        byEntity: {},
        companyTotal: new Decimal(0),
        intercompany: new Decimal(0),
        nci: new Decimal(0),
        fxDifference: new Decimal(0),
        otherAdjustments: new Decimal(0),
        consolidated: new Decimal(0),
      };
      map.set(l.accountId, row);
    }
    const amt = new Decimal(l.amount);
    row.consolidated = row.consolidated.plus(amt);
    if (l.stage === "translated") {
      row.companyTotal = row.companyTotal.plus(amt);
      if (l.entityId) {
        row.byEntity[l.entityId] = (row.byEntity[l.entityId] ?? new Decimal(0)).plus(amt);
      }
    } else if (l.stage === "intercompany_elimination" || l.stage === "investment_elimination") {
      row.intercompany = row.intercompany.plus(amt);
    } else if (l.stage === "minority_interest") {
      row.nci = row.nci.plus(amt);
    } else if (l.stage === "translation_difference") {
      row.fxDifference = row.fxDifference.plus(amt);
    } else {
      // adjustment + anything else
      row.otherAdjustments = row.otherAdjustments.plus(amt);
    }
  }

  const rows = [...map.values()]
    .filter((r) => !r.consolidated.isZero())
    .sort((a, b) => a.code.localeCompare(b.code));

  return { run, entities: entityRows, rows, presentationCurrency };
}

export type CashFlowLine = {
  key: string;
  label: string;
  amount: Decimal;
  section: "operating" | "investing" | "financing" | "summary";
  accountId?: string;
};

export type CashFlowStatement = {
  run: typeof consolidationRuns.$inferSelect;
  priorRunId: string | null;
  lines: CashFlowLine[];
  presentationCurrency: string;
  openingCash: Decimal;
  closingCash: Decimal;
  netChange: Decimal;
};

function signedStatementAmount(type: ReportAccount["type"], amount: Decimal) {
  if (type === "asset" || type === "expense") return amount;
  return amount.neg();
}

function accountTotalMap(accounts: ReportAccount[]) {
  return new Map(accounts.map((a) => [a.accountId, a]));
}

/** Indirect cash flow from current vs prior consolidated balances + CoA cashFlowClass. */
export async function getCashFlowStatement(
  orgId: string,
  periodId: string,
  presentationCurrency: string,
): Promise<CashFlowStatement | null> {
  const current = await getLatestReport(orgId, periodId, presentationCurrency);
  if (!current) return null;

  const [period] = await db.select().from(periods).where(eq(periods.id, periodId));
  if (!period) return null;

  // Prior normal month (specialPeriod 0), or prior special period within same month.
  let priorPeriodId: string | null = null;
  if ((period.specialPeriod ?? 0) > 0) {
    const [prevSp] = await db
      .select({ id: periods.id })
      .from(periods)
      .where(
        and(
          eq(periods.orgId, orgId),
          eq(periods.year, period.year),
          eq(periods.month, period.month),
          eq(periods.specialPeriod, (period.specialPeriod ?? 1) - 1),
        ),
      );
    priorPeriodId = prevSp?.id ?? null;
  }
  if (!priorPeriodId) {
    const priorMonth = period.month === 1 ? 12 : period.month - 1;
    const priorYear = period.month === 1 ? period.year - 1 : period.year;
    const [prior] = await db
      .select({ id: periods.id })
      .from(periods)
      .where(
        and(
          eq(periods.orgId, orgId),
          eq(periods.year, priorYear),
          eq(periods.month, priorMonth),
          eq(periods.specialPeriod, 0),
        ),
      );
    priorPeriodId = prior?.id ?? null;
  }

  const prior = priorPeriodId ? await getLatestReport(orgId, priorPeriodId, presentationCurrency) : null;

  const meta = await db
    .select({
      id: groupAccounts.id,
      code: groupAccounts.code,
      name: groupAccounts.name,
      type: groupAccounts.type,
      cashFlowClass: groupAccounts.cashFlowClass,
      systemTag: groupAccounts.systemTag,
    })
    .from(groupAccounts)
    .where(eq(groupAccounts.orgId, orgId));

  const metaById = new Map(meta.map((m) => [m.id, m]));
  const curMap = accountTotalMap(current.accounts);
  const priorMap = accountTotalMap(prior?.accounts ?? []);

  const revenue = current.accounts
    .filter((a) => a.type === "revenue")
    .reduce((s, a) => s.plus(a.amount.neg()), new Decimal(0));
  const expense = current.accounts
    .filter((a) => a.type === "expense")
    .reduce((s, a) => s.plus(a.amount), new Decimal(0));
  const netProfit = revenue.minus(expense);

  const lines: CashFlowLine[] = [
    { key: "profit", label: "Profit / (loss) for the period", amount: netProfit, section: "operating" },
  ];

  // Non-cash add-backs: depreciation-like expense accounts (code 6100 or name match)
  for (const a of current.accounts) {
    const m = metaById.get(a.accountId);
    if (!m) continue;
    if (m.type === "expense" && (/depreciat|amortis/i.test(m.name) || m.code === "6100")) {
      lines.push({
        key: `nc-${a.accountId}`,
        label: `Add back: ${m.name}`,
        amount: a.amount,
        section: "operating",
        accountId: a.accountId,
      });
    }
  }

  const delta = (accountId: string) => {
    const cur = curMap.get(accountId);
    const prv = priorMap.get(accountId);
    const curAmt = cur ? signedStatementAmount(cur.type, cur.amount) : new Decimal(0);
    const prvAmt = prv ? signedStatementAmount(prv.type, prv.amount) : new Decimal(0);
    return curAmt.minus(prvAmt);
  };

  let openingCash = new Decimal(0);
  let closingCash = new Decimal(0);

  for (const m of meta) {
    const cls = m.cashFlowClass ?? "none";
    if (cls === "none" || cls === "cash") {
      if (cls === "cash" || m.code === "1800") {
        const cur = curMap.get(m.id);
        const prv = priorMap.get(m.id);
        closingCash = closingCash.plus(cur ? signedStatementAmount(cur.type, cur.amount) : 0);
        openingCash = openingCash.plus(prv ? signedStatementAmount(prv.type, prv.amount) : 0);
      }
      continue;
    }
    // Skip pure P&L accounts for Δ (already in profit) except we already handled depreciation
    if (m.type === "revenue" || m.type === "expense") continue;
    if (m.systemTag === "retained_earnings" || m.systemTag === "translation_reserve") continue;

    const d = delta(m.id);
    if (d.isZero()) continue;

    // BS increase in asset uses cash (negative for operating WC); increase in liability provides cash
    let cfAmount = d.neg();
    if (m.type === "liability" || m.type === "equity") {
      cfAmount = d; // increase in liability/equity = cash in for financing; for operating liabilities same
    }

    const section = cls as "operating" | "investing" | "financing";
    lines.push({
      key: `d-${m.id}`,
      label: `Change in ${m.name}`,
      amount: cfAmount,
      section,
      accountId: m.id,
    });
  }

  const sumSection = (s: CashFlowLine["section"]) =>
    lines.filter((l) => l.section === s).reduce((acc, l) => acc.plus(l.amount), new Decimal(0));

  const op = sumSection("operating");
  const inv = sumSection("investing");
  const fin = sumSection("financing");
  const netChange = op.plus(inv).plus(fin);

  lines.push(
    { key: "op-total", label: "Net cash from operating activities", amount: op, section: "summary" },
    { key: "inv-total", label: "Net cash from investing activities", amount: inv, section: "summary" },
    { key: "fin-total", label: "Net cash from financing activities", amount: fin, section: "summary" },
    { key: "net", label: "Net increase / (decrease) in cash", amount: netChange, section: "summary" },
    { key: "open", label: "Cash at beginning of period", amount: openingCash, section: "summary" },
    { key: "close", label: "Cash at end of period", amount: closingCash, section: "summary" },
  );

  return {
    run: current.run,
    priorRunId: prior?.run.id ?? null,
    lines,
    presentationCurrency,
    openingCash,
    closingCash,
    netChange,
  };
}
