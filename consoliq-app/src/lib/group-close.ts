import "server-only";
import Decimal from "decimal.js";
import { and, count, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  consolidationRuns,
  entities,
  entityAccounts,
  fxRates,
  groupAccounts,
  journals,
  trialBalances,
} from "@/db/schema";
import { buildGroupTree, flattenTree } from "@/lib/group";
import { getIntercompanyWorkspace } from "@/lib/intercompany";
import { getLatestReport, getReconciliationMatrix } from "@/lib/reports";

const ZERO = new Decimal(0);

export type CloseStepStatus = "done" | "active" | "todo";

export type CloseStep = {
  n: number;
  label: string;
  detail: string;
  status: CloseStepStatus;
  href: string;
};

export type GroupCloseSummary = {
  kpis: {
    revenue: Decimal;
    netProfit: Decimal;
    totalAssets: Decimal;
    nci: Decimal;
  };
  steps: CloseStep[];
  profitBridge: { label: string; value: number; kind: "add" | "sub" | "total" }[];
  revenueByEntity: { code: string; name: string; value: number }[];
  entities: {
    code: string;
    name: string;
    currency: string;
    ownershipPct: string;
    effectivePct: string;
    depth: number;
  }[];
  currencies: string[];
  hasRun: boolean;
};

/** Debit-positive books: P&L contribution to profit is -amount for both revenue and expense. */
function plContribution(amount: Decimal) {
  return amount.neg();
}

function revenueDisplay(amount: Decimal) {
  // Credit balances are negative; show as positive sales.
  return amount.neg().abs();
}

/** Build the Group Close cockpit for one period. */
export async function getGroupCloseSummary(
  orgId: string,
  periodId: string,
  presentationCurrency: string,
  periodLocked: boolean,
): Promise<GroupCloseSummary> {
  const entityRows = await db
    .select()
    .from(entities)
    .where(and(eq(entities.orgId, orgId), eq(entities.active, true)));
  const tree = flattenTree(buildGroupTree(entityRows));
  const currencies = [...new Set(entityRows.map((e) => e.functionalCurrency))];
  const foreign = currencies.filter((c) => c !== presentationCurrency);

  const [report, matrix, ic, [tbStats], fx, [runCount], [jrStats], [mapping], nciAccounts] =
    await Promise.all([
      getLatestReport(orgId, periodId, presentationCurrency),
      getReconciliationMatrix(orgId, periodId, presentationCurrency),
      getIntercompanyWorkspace(orgId, periodId, presentationCurrency),
      db
        .select({
          uploaded: count(),
          approved: sql<number>`count(*) filter (where ${trialBalances.status} = 'approved')`.mapWith(Number),
          submitted: sql<number>`count(*) filter (where ${trialBalances.status} = 'submitted')`.mapWith(Number),
        })
        .from(trialBalances)
        .innerJoin(entities, eq(entities.id, trialBalances.entityId))
        .where(and(eq(trialBalances.periodId, periodId), eq(entities.orgId, orgId))),
      db.select({ currency: fxRates.currency }).from(fxRates).where(eq(fxRates.periodId, periodId)),
      db.select({ n: count() }).from(consolidationRuns).where(eq(consolidationRuns.periodId, periodId)),
      db
        .select({
          total: count(),
          pending: sql<number>`count(*) filter (where ${journals.status} in ('draft','submitted'))`.mapWith(
            Number,
          ),
        })
        .from(journals)
        .where(and(eq(journals.periodId, periodId), eq(journals.orgId, orgId))),
      db
        .select({ total: count(), mapped: count(entityAccounts.groupAccountId) })
        .from(entityAccounts)
        .innerJoin(entities, eq(entities.id, entityAccounts.entityId))
        .where(eq(entities.orgId, orgId)),
      db
        .select({ id: groupAccounts.id, systemTag: groupAccounts.systemTag })
        .from(groupAccounts)
        .where(eq(groupAccounts.orgId, orgId)),
    ]);

  const entityCount = entityRows.length;
  const fxHave = new Set(fx.map((f) => f.currency));
  const fxMissing = foreign.filter((c) => !fxHave.has(c));
  const hasRun = runCount.n > 0;
  const unmapped = mapping.total - mapping.mapped;
  const icBreaks = ic.pairs.filter((p) => !p.matched).length + ic.missingPartner.length;

  const status = (done: boolean, started: boolean): CloseStepStatus =>
    done ? "done" : started ? "active" : "todo";

  const steps: CloseStep[] = [
    {
      n: 1,
      label: "Collect",
      detail: `${tbStats.uploaded} of ${entityCount} trial balances uploaded`,
      status: status(entityCount > 0 && tbStats.uploaded >= entityCount, tbStats.uploaded > 0),
      href: "/trial-balances",
    },
    {
      n: 2,
      label: "Map & validate",
      detail: mapping.total
        ? unmapped > 0
          ? `${unmapped} mapping(s) to confirm`
          : `${mapping.mapped} of ${mapping.total} accounts mapped`
        : "No accounts imported yet",
      status: status(mapping.total > 0 && unmapped === 0, mapping.mapped > 0),
      href: "/accounts",
    },
    {
      n: 3,
      label: "Translate",
      detail: foreign.length
        ? fxMissing.length
          ? `Rates missing: ${fxMissing.join(", ")}`
          : `Rates set for ${foreign.join(", ")}`
        : "All entities report in presentation currency",
      status: status(
        fxMissing.length === 0 && (foreign.length === 0 ? tbStats.uploaded > 0 : true),
        fxHave.size > 0 || foreign.length === 0,
      ),
      href: "/fx",
    },
    {
      n: 4,
      label: "Intercompany",
      detail:
        icBreaks > 0 ? `${icBreaks} unresolved item(s)` : hasRun ? "Matched in latest run" : "Tag partners on TBs",
      status: status(hasRun && icBreaks === 0, ic.balances.length > 0 || hasRun),
      href: "/intercompany",
    },
    {
      n: 5,
      label: "Eliminate",
      detail: hasRun ? `${runCount.n} consolidation run${runCount.n === 1 ? "" : "s"}` : "Not run yet",
      status: status(hasRun, false),
      href: "/consolidation",
    },
    {
      n: 6,
      label: "Adjust",
      detail: jrStats.total ? `${jrStats.pending} of ${jrStats.total} journals pending` : "No group journals",
      status: status(hasRun && jrStats.pending === 0, jrStats.total > 0),
      href: "/journals",
    },
    {
      n: 7,
      label: "Approve",
      detail:
        tbStats.uploaded === 0
          ? "No TBs yet"
          : tbStats.approved >= entityCount && tbStats.approved === tbStats.uploaded
            ? "All trial balances approved"
            : `${tbStats.approved} of ${tbStats.uploaded} TBs approved · ${tbStats.submitted} awaiting`,
      status: status(
        tbStats.uploaded > 0 && tbStats.approved === tbStats.uploaded && tbStats.uploaded >= entityCount,
        tbStats.approved > 0 || tbStats.submitted > 0,
      ),
      href: "/review",
    },
    {
      n: 8,
      label: "Report",
      detail: periodLocked ? "Period locked" : hasRun ? "Reconciliation report ready" : "Run consolidation first",
      status: status(periodLocked, hasRun),
      href: "/reports",
    },
  ];

  const nciIds = new Set(
    nciAccounts.filter((t) => t.systemTag === "nci_equity" || t.systemTag === "nci_profit").map((t) => t.id),
  );
  const nciProfitIds = new Set(nciAccounts.filter((t) => t.systemTag === "nci_profit").map((t) => t.id));

  let revenue = ZERO;
  let expense = ZERO;
  let totalAssets = ZERO;
  let nci = ZERO;
  let nciPl = ZERO;
  if (report) {
    for (const a of report.accounts) {
      if (a.type === "revenue") revenue = revenue.plus(a.amount.neg());
      if (a.type === "expense") expense = expense.plus(a.amount);
      if (a.type === "asset") totalAssets = totalAssets.plus(a.amount.abs());
      if (nciIds.has(a.accountId)) nci = nci.plus(a.amount.abs());
      if (nciProfitIds.has(a.accountId)) nciPl = nciPl.plus(a.amount.neg());
    }
  }
  const netProfit = revenue.minus(expense);

  const revenueByEntity: { code: string; name: string; value: number }[] = [];
  const entityProfits: { code: string; value: Decimal }[] = [];
  let icPl = ZERO;
  let adjPl = ZERO;

  if (matrix) {
    const profitMap = new Map<string, Decimal>();
    const revMap = new Map<string, Decimal>();
    for (const e of matrix.entities) {
      profitMap.set(e.code, ZERO);
      revMap.set(e.code, ZERO);
    }

    for (const row of matrix.rows) {
      if (row.type !== "revenue" && row.type !== "expense") continue;
      for (const [eid, amt] of Object.entries(row.byEntity)) {
        const ent = matrix.entities.find((e) => e.id === eid);
        if (!ent) continue;
        const d = new Decimal(amt);
        profitMap.set(ent.code, (profitMap.get(ent.code) ?? ZERO).plus(plContribution(d)));
        if (row.type === "revenue") {
          revMap.set(ent.code, (revMap.get(ent.code) ?? ZERO).plus(revenueDisplay(d)));
        }
      }
      icPl = icPl.plus(plContribution(row.intercompany));
      // Journals / other adj on P&L — exclude nci_profit (handled from system tag).
      if (!nciProfitIds.has(row.accountId)) {
        adjPl = adjPl.plus(plContribution(row.otherAdjustments));
      }
    }

    for (const e of matrix.entities) {
      const rev = revMap.get(e.code) ?? ZERO;
      if (!rev.isZero()) revenueByEntity.push({ code: e.code, name: e.name, value: rev.toNumber() });
      const profit = profitMap.get(e.code) ?? ZERO;
      if (!profit.isZero()) entityProfits.push({ code: e.code, value: profit });
    }
    revenueByEntity.sort((a, b) => b.value - a.value);
    entityProfits.sort((a, b) => a.code.localeCompare(b.code));
  }

  const bridge: GroupCloseSummary["profitBridge"] = [];
  for (const ep of entityProfits) {
    bridge.push({
      label: ep.code,
      value: ep.value.toNumber(),
      kind: ep.value.gte(0) ? "add" : "sub",
    });
  }
  if (!icPl.isZero()) {
    bridge.push({ label: "IC elim.", value: icPl.toNumber(), kind: icPl.gte(0) ? "add" : "sub" });
  }
  if (!nciPl.isZero()) {
    bridge.push({ label: "NCI", value: nciPl.toNumber(), kind: nciPl.gte(0) ? "add" : "sub" });
  }
  if (!adjPl.isZero()) {
    bridge.push({ label: "Adjust.", value: adjPl.toNumber(), kind: adjPl.gte(0) ? "add" : "sub" });
  }
  bridge.push({ label: "Group", value: netProfit.toNumber(), kind: "total" });

  return {
    kpis: { revenue, netProfit, totalAssets, nci },
    steps,
    profitBridge: bridge,
    revenueByEntity,
    entities: tree.map((e) => ({
      code: e.code,
      name: e.name,
      currency: e.functionalCurrency,
      ownershipPct: e.ownershipPct,
      effectivePct: e.effectivePct.toFixed(2),
      depth: e.depth,
    })),
    currencies,
    hasRun,
  };
}
