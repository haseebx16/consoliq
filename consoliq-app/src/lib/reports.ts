import "server-only";
import Decimal from "decimal.js";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { loadAndConsolidate } from "@/lib/consolidation/load";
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
  isIntercompany: boolean;
  systemTag: string | null;
  cashFlowClass: string | null;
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

  const [coa, lines] = await Promise.all([
    db
      .select({
        accountId: groupAccounts.id,
        code: groupAccounts.code,
        name: groupAccounts.name,
        type: groupAccounts.type,
        category: groupAccounts.category,
        isIntercompany: groupAccounts.isIntercompany,
        systemTag: groupAccounts.systemTag,
        cashFlowClass: groupAccounts.cashFlowClass,
      })
      .from(groupAccounts)
      .where(eq(groupAccounts.orgId, orgId)),
    db
      .select({
        accountId: consolidationLines.groupAccountId,
        amount: consolidationLines.amount,
      })
      .from(consolidationLines)
      .where(eq(consolidationLines.runId, run.id)),
  ]);

  const totals = new Map<string, Decimal>();
  for (const l of lines) {
    totals.set(l.accountId, (totals.get(l.accountId) ?? new Decimal(0)).plus(l.amount));
  }

  const accounts: ReportAccount[] = coa
    .map((a) => ({
      ...a,
      amount: totals.get(a.accountId) ?? new Decimal(0),
    }))
    .sort((a, b) => a.code.localeCompare(b.code));

  return { run, accounts, presentationCurrency };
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

function emptyReconRow(
  accountId: string,
  meta: { code: string; name: string; type: ReportAccount["type"]; category: string | null },
): ReconRow {
  return {
    accountId,
    code: meta.code,
    name: meta.name,
    type: meta.type,
    category: meta.category,
    byEntity: {},
    companyTotal: new Decimal(0),
    intercompany: new Decimal(0),
    nci: new Decimal(0),
    fxDifference: new Decimal(0),
    otherAdjustments: new Decimal(0),
    consolidated: new Decimal(0),
  };
}

function applyReconLine(
  map: Map<string, ReconRow>,
  l: {
    accountId: string;
    amount: Decimal.Value;
    stage: string;
    entityId: string | null;
    code: string;
    name: string;
    type: ReportAccount["type"];
    category: string | null;
  },
) {
  let row = map.get(l.accountId);
  if (!row) {
    row = emptyReconRow(l.accountId, l);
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
    row.otherAdjustments = row.otherAdjustments.plus(amt);
  }
}

async function reconEntities(orgId: string): Promise<ReconEntityCol[]> {
  return db
    .select({
      id: entities.id,
      code: entities.code,
      name: entities.name,
      currency: entities.functionalCurrency,
    })
    .from(entities)
    .where(and(eq(entities.orgId, orgId), eq(entities.active, true)))
    .orderBy(asc(entities.code));
}

/** Client deliverable: company | IC | FX | other adj | consolidated. */
export async function getReconciliationMatrix(
  orgId: string,
  periodId: string,
  presentationCurrency: string,
  opts: { includeUnapprovedJournals?: boolean } = {},
): Promise<ReconciliationMatrix | null> {
  const [run] = await db
    .select()
    .from(consolidationRuns)
    .where(and(eq(consolidationRuns.orgId, orgId), eq(consolidationRuns.periodId, periodId)))
    .orderBy(desc(consolidationRuns.createdAt))
    .limit(1);
  if (!run) return null;

  const entityRows = await reconEntities(orgId);

  if (opts.includeUnapprovedJournals) {
    const loaded = await loadAndConsolidate(orgId, periodId, presentationCurrency, {
      includeUnapprovedJournals: true,
    });
    if (loaded.result.errors.length) return getReconciliationMatrix(orgId, periodId, presentationCurrency);

    const coa = await db
      .select({
        id: groupAccounts.id,
        code: groupAccounts.code,
        name: groupAccounts.name,
        type: groupAccounts.type,
        category: groupAccounts.category,
      })
      .from(groupAccounts)
      .where(eq(groupAccounts.orgId, orgId));
    const byId = new Map(coa.map((a) => [a.id, a]));
    const map = new Map<string, ReconRow>();
    for (const l of loaded.result.lines) {
      const a = byId.get(l.accountId);
      if (!a) continue;
      applyReconLine(map, {
        accountId: l.accountId,
        amount: l.amount,
        stage: l.stage,
        entityId: l.entityId,
        code: a.code,
        name: a.name,
        type: a.type,
        category: a.category,
      });
    }
    const extra = loaded.previewJournals.map((j) => {
      const label = `GJ-${String(j.number).padStart(4, "0")}`;
      return `${label} is ${j.status}. Unapproved adjustments are shown in this view only.`;
    });
    return {
      run: { ...run, preview: true, warnings: [...(run.warnings ?? []), ...extra] },
      entities: entityRows,
      rows: [...map.values()].filter((r) => !r.consolidated.isZero()).sort((a, b) => a.code.localeCompare(b.code)),
      presentationCurrency,
    };
  }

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
  for (const l of lines) applyReconLine(map, l);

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

function isCashAccount(m: { cashFlowClass: string | null; code: string; name: string }) {
  return m.cashFlowClass === "cash" || m.code === "1800" || /cash/i.test(m.name);
}

function isDepreciation(m: { type: string; code: string; name: string }) {
  return m.type === "expense" && (/depreciat|amortis/i.test(m.name) || m.code === "6100");
}

function isPpeLike(m: { type: string; name: string; cashFlowClass: string | null }) {
  return (
    m.type === "asset" &&
    (m.cashFlowClass === "investing" ||
      /property|plant|equipment|right-of-use|intangible|goodwill/i.test(m.name))
  );
}

function flowSection(m: {
  type: ReportAccount["type"];
  cashFlowClass: string | null;
  category: string | null;
}): "operating" | "investing" | "financing" {
  if (m.cashFlowClass === "operating" || m.cashFlowClass === "investing" || m.cashFlowClass === "financing") {
    return m.cashFlowClass;
  }
  if (m.type === "equity") return "financing";
  if (m.type === "asset" && /non-current/i.test(m.category ?? "")) return "investing";
  return "operating";
}

/** Indirect cash flow. Articulates every non-cash BS movement so opening + net change = closing cash. */
export async function getCashFlowStatement(
  orgId: string,
  periodId: string,
  presentationCurrency: string,
): Promise<CashFlowStatement | null> {
  const current = await getLatestReport(orgId, periodId, presentationCurrency);
  if (!current) return null;

  const [period] = await db.select().from(periods).where(eq(periods.id, periodId));
  if (!period) return null;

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
    const [priorRow] = await db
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
    priorPeriodId = priorRow?.id ?? null;
  }

  const prior = priorPeriodId ? await getLatestReport(orgId, priorPeriodId, presentationCurrency) : null;
  const curMap = accountTotalMap(current.accounts);
  const priorMap = accountTotalMap(prior?.accounts ?? []);

  const signed = (row: ReportAccount | undefined) =>
    row ? signedStatementAmount(row.type, row.amount) : new Decimal(0);
  const delta = (id: string) => signed(curMap.get(id)).minus(signed(priorMap.get(id)));

  const netProfit = current.accounts
    .filter((a) => a.type === "revenue" || a.type === "expense")
    .reduce((s, a) => s.plus(a.amount), new Decimal(0))
    .neg();

  const lines: CashFlowLine[] = [
    { key: "profit", label: "Profit / (loss) for the period", amount: netProfit, section: "operating" },
  ];

  let depAddback = new Decimal(0);
  for (const a of current.accounts) {
    if (!isDepreciation(a)) continue;
    if (a.amount.isZero()) continue;
    depAddback = depAddback.plus(a.amount);
    lines.push({
      key: `nc-${a.accountId}`,
      label: `Add back: ${a.name}`,
      amount: a.amount,
      section: "operating",
      accountId: a.accountId,
    });
  }

  let openingCash = new Decimal(0);
  let closingCash = new Decimal(0);

  for (const a of current.accounts) {
    if (a.type === "revenue" || a.type === "expense") continue;
    if (a.systemTag === "retained_earnings") continue;
    if (isCashAccount(a)) {
      closingCash = closingCash.plus(signed(a));
      openingCash = openingCash.plus(signed(priorMap.get(a.accountId)));
      continue;
    }

    if (isPpeLike(a)) continue;

    const d = delta(a.accountId);
    if (d.isZero()) continue;

    const cfAmount = a.type === "liability" || a.type === "equity" ? d : d.neg();
    lines.push({
      key: `d-${a.accountId}`,
      label: `Change in ${a.name}`,
      amount: cfAmount,
      section: flowSection(a),
      accountId: a.accountId,
    });
  }

  // Capex = increase in net PPE + depreciation
  const ppeDelta = current.accounts
    .filter((a) => a.type !== "revenue" && a.type !== "expense" && isPpeLike(a) && !isCashAccount(a))
    .reduce((s, a) => s.plus(delta(a.accountId)), new Decimal(0));
  const capex = ppeDelta.plus(depAddback).neg();
  if (!capex.isZero()) {
    lines.push({
      key: "capex",
      label: "Purchase of property, plant and equipment",
      amount: capex,
      section: "investing",
    });
  }

  const sumSection = (s: CashFlowLine["section"]) =>
    lines.filter((l) => l.section === s).reduce((acc, l) => acc.plus(l.amount), new Decimal(0));

  const op = sumSection("operating");
  const inv = sumSection("investing");
  const fin = sumSection("financing");
  let netChange = op.plus(inv).plus(fin);
  const actualNet = closingCash.minus(openingCash);
  const residual = actualNet.minus(netChange);
  if (!residual.isZero()) {
    lines.push({
      key: "residual",
      label: "Other working capital movements",
      amount: residual,
      section: "operating",
    });
    netChange = actualNet;
  }

  const opFinal = sumSection("operating");

  lines.push(
    { key: "op-total", label: "Net cash from operating activities", amount: opFinal, section: "summary" },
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
