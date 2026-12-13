import "server-only";
import Decimal from "decimal.js";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  entities,
  entityAccounts,
  fxRates,
  groupAccounts,
  journalLines,
  journals,
  trialBalanceLines,
  trialBalances,
} from "@/db/schema";
import { buildGroupTree, flattenTree } from "@/lib/group";
import {
  consolidate,
  type EngineAccount,
  type EngineEntity,
  type EngineInput,
  type EngineJournalLine,
  type EngineLine,
  type EngineResult,
} from "./engine";

export type LoadResult = {
  input: EngineInput;
  result: EngineResult;
  /** Trial balances that were included even though they are not approved */
  previewEntities: { id: string; code: string; status: string }[];
  /** Journals that were included even though they are not approved */
  previewJournals: { number: number; status: string }[];
  /** Entities that have no usable trial balance for this period */
  missingEntities: { id: string; code: string; name: string }[];
};

/**
 * Loads the period's data from the database, builds the engine input, and runs consolidation.
 * Does not write anything. Callers decide whether to persist.
 */
export async function loadAndConsolidate(
  orgId: string,
  periodId: string,
  presentationCurrency: string,
  opts: { includeUnapproved?: boolean; includeUnapprovedJournals?: boolean } = {},
): Promise<LoadResult> {
  const includeUnapproved = opts.includeUnapproved ?? false;
  const includeUnapprovedJournals = opts.includeUnapprovedJournals ?? false;

  const [entityRows, accounts, rates, periodTbs] = await Promise.all([
    db.select().from(entities).where(and(eq(entities.orgId, orgId), eq(entities.active, true))),
    db.select().from(groupAccounts).where(eq(groupAccounts.orgId, orgId)),
    db.select().from(fxRates).where(eq(fxRates.periodId, periodId)),
    db
      .select({
        id: trialBalances.id,
        entityId: trialBalances.entityId,
        status: trialBalances.status,
      })
      .from(trialBalances)
      .where(eq(trialBalances.periodId, periodId)),
  ]);

  const tree = flattenTree(buildGroupTree(entityRows));
  const engineEntities: EngineEntity[] = tree.map((e) => ({
    id: e.id,
    code: e.code,
    parentId: e.parentId,
    functionalCurrency: e.functionalCurrency,
    method: e.method,
    ownershipPct: new Decimal(e.ownershipPct),
    effectivePct: e.effectivePct,
    acquisitionEquity: e.acquisitionEquity === null ? null : new Decimal(e.acquisitionEquity),
  }));

  const allowedStatuses = includeUnapproved
    ? (["approved", "submitted", "draft", "rejected"] as const)
    : (["approved"] as const);
  const usableTbs = periodTbs.filter((t) => (allowedStatuses as readonly string[]).includes(t.status));
  const previewEntities = usableTbs
    .filter((t) => t.status !== "approved")
    .map((t) => {
      const e = entityRows.find((x) => x.id === t.entityId)!;
      return { id: e.id, code: e.code, status: t.status };
    });

  const entitiesWithData = new Set(usableTbs.map((t) => t.entityId));
  const missingEntities = entityRows
    .filter((e) => e.method === "full" && !entitiesWithData.has(e.id))
    .map((e) => ({ id: e.id, code: e.code, name: e.name }));

  const engineAccounts: EngineAccount[] = accounts.map((a) => ({
    id: a.id,
    code: a.code,
    type: a.type,
    rateType: a.rateType,
    systemTag: a.systemTag,
  }));

  let lines: EngineLine[] = [];
  if (usableTbs.length) {
    const raw = await db
      .select({
        id: trialBalanceLines.id,
        entityId: trialBalances.entityId,
        accountId: entityAccounts.groupAccountId,
        debit: trialBalanceLines.debit,
        credit: trialBalanceLines.credit,
        partnerId: trialBalanceLines.counterpartyEntityId,
      })
      .from(trialBalanceLines)
      .innerJoin(trialBalances, eq(trialBalances.id, trialBalanceLines.trialBalanceId))
      .innerJoin(entityAccounts, eq(entityAccounts.id, trialBalanceLines.entityAccountId))
      .where(
        inArray(
          trialBalanceLines.trialBalanceId,
          usableTbs.map((t) => t.id),
        ),
      );

    const unmapped = raw.filter((r) => !r.accountId);
    if (unmapped.length) {
      // The engine needs every line mapped. Surface this as a hard error via a fake result.
      const codes = [
        ...new Set(
          unmapped.map((r) => entityRows.find((e) => e.id === r.entityId)?.code ?? "?"),
        ),
      ];
      return {
        input: emptyInput(presentationCurrency, engineEntities, engineAccounts),
        result: {
          lines: [],
          icPairs: [],
          warnings: [],
          errors: [
            `${unmapped.length} trial balance line(s) are unmapped in ${codes.join(", ")}. Map every account before consolidating.`,
          ],
          includedEntityIds: [],
        },
        previewEntities,
        previewJournals: [],
        missingEntities,
      };
    }

    lines = raw.map((r) => ({
      id: r.id,
      entityId: r.entityId,
      accountId: r.accountId!,
      amount: new Decimal(r.debit).minus(r.credit),
      partnerId: r.partnerId,
    }));
  }

  const journalStatuses = includeUnapprovedJournals
    ? (["approved", "submitted", "draft"] as const)
    : (["approved"] as const);

  const journalRows = await db
    .select({
      id: journalLines.id,
      journalId: journals.id,
      journalNumber: journals.number,
      journalStatus: journals.status,
      entityId: journalLines.entityId,
      accountId: journalLines.groupAccountId,
      debit: journalLines.debit,
      credit: journalLines.credit,
      memo: journalLines.memo,
    })
    .from(journalLines)
    .innerJoin(journals, eq(journals.id, journalLines.journalId))
    .where(
      and(
        eq(journals.periodId, periodId),
        eq(journals.orgId, orgId),
        inArray(journals.status, [...journalStatuses]),
      ),
    );

  const previewJournals = [
    ...new Map(
      journalRows
        .filter((j) => j.journalStatus !== "approved")
        .map((j) => [j.journalId, { number: j.journalNumber, status: j.journalStatus }]),
    ).values(),
  ];

  const journalLinesIn: EngineJournalLine[] = journalRows.map((j) => ({
    id: j.id,
    journalNumber: j.journalNumber,
    entityId: j.entityId,
    accountId: j.accountId,
    amount: new Decimal(j.debit).minus(j.credit),
    memo: j.memo,
  }));

  const input: EngineInput = {
    presentationCurrency,
    entities: engineEntities,
    accounts: engineAccounts,
    entitiesWithData,
    lines,
    rates: rates.map((r) => ({
      currency: r.currency,
      closing: new Decimal(r.closing),
      average: new Decimal(r.average),
      historical: new Decimal(r.historical),
    })),
    journalLines: journalLinesIn,
  };

  const result = consolidate(input);
  return { input, result, previewEntities, previewJournals, missingEntities };
}

function emptyInput(
  presentationCurrency: string,
  entities: EngineEntity[],
  accounts: EngineAccount[],
): EngineInput {
  return {
    presentationCurrency,
    entities,
    accounts,
    entitiesWithData: new Set(),
    lines: [],
    rates: [],
    journalLines: [],
  };
}
