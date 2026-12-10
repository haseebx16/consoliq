import "server-only";
import Decimal from "decimal.js";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  apiTokens,
  auditLog,
  entities,
  entityAccounts,
  fxRates,
  trialBalanceLines,
  trialBalances,
  user,
} from "@/db/schema";
import { buildGroupTree, flattenTree } from "@/lib/group";
import { periodLabel } from "@/lib/format";

const ZERO = new Decimal(0);

export type PipelineStageKey = "extract" | "land" | "validate" | "map" | "normalize" | "load";

export type PipelineStage = {
  key: PipelineStageKey;
  label: string;
  done: boolean;
};

export type IngestMethod = "file" | "push" | "none";

export type PipelineEntity = {
  id: string;
  code: string;
  name: string;
  currency: string;
  depth: number;
  tbId: string | null;
  loadLabel: string | null;
  status: string | null;
  source: IngestMethod;
  sourceLabel: string;
  fileName: string | null;
  uploaderName: string | null;
  updatedAt: Date | null;
  lines: number;
  mapped: number;
  unmapped: number;
  totalDebit: Decimal;
  totalCredit: Decimal;
  balanced: boolean;
  stages: PipelineStage[];
};

export type CommonTbRow = {
  tbId: string;
  loadLabel: string;
  entityCode: string;
  entityName: string;
  periodLabel: string;
  source: IngestMethod;
  accountCode: string;
  accountName: string;
  localAmount: Decimal;
  currency: string;
  groupAmount: Decimal | null;
  mapped: boolean;
};

export type LoadHistoryRow = {
  id: number;
  loadLabel: string;
  entityCode: string;
  method: IngestMethod;
  records: number | null;
  status: string;
  at: Date;
  userEmail: string | null;
  fileName: string | null;
  tbId: string | null;
};

export type DataPipelineBundle = {
  entities: PipelineEntity[];
  commonRows: CommonTbRow[];
  history: LoadHistoryRow[];
  pushTokensActive: number;
  accountsInStore: number;
  focus: PipelineEntity | null;
  focusLines: {
    code: string;
    name: string;
    debit: string;
    credit: string;
    mapped: boolean;
  }[];
};

function loadLabel(tbId: string) {
  return `TB-${tbId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

function methodFromSource(source: string | null | undefined): IngestMethod {
  if (source === "api") return "push";
  if (source === "upload") return "file";
  return "none";
}

function buildStages(opts: {
  hasTb: boolean;
  lines: number;
  balanced: boolean;
  unmapped: number;
  status: string | null;
}): PipelineStage[] {
  const landed = opts.hasTb && opts.lines > 0;
  const mapped = landed && opts.unmapped === 0;
  const loaded = opts.status === "submitted" || opts.status === "approved";
  return [
    { key: "extract", label: "Extract", done: opts.hasTb },
    { key: "land", label: "Land raw", done: landed },
    { key: "validate", label: "Validate", done: landed && opts.balanced },
    { key: "map", label: "Map", done: mapped },
    { key: "normalize", label: "Normalize", done: landed },
    { key: "load", label: "Load", done: loaded },
  ];
}

export async function getDataPipeline(
  orgId: string,
  period: { id: string; year: number; month: number; specialPeriod: number | null },
  presentationCurrency: string,
  focusEntityKey?: string | null,
): Promise<DataPipelineBundle> {
  const entityRows = await db
    .select()
    .from(entities)
    .where(and(eq(entities.orgId, orgId), eq(entities.active, true)));
  const tree = flattenTree(buildGroupTree(entityRows));
  const entityIds = tree.map((e) => e.id);
  const plabel = periodLabel(period);

  const uploader = alias(user, "uploader");
  const tbs = entityIds.length
    ? await db
        .select({
          id: trialBalances.id,
          entityId: trialBalances.entityId,
          status: trialBalances.status,
          source: trialBalances.source,
          fileName: trialBalances.fileName,
          updatedAt: trialBalances.updatedAt,
          uploaderName: uploader.name,
        })
        .from(trialBalances)
        .leftJoin(uploader, eq(uploader.id, trialBalances.uploadedBy))
        .where(and(eq(trialBalances.periodId, period.id), inArray(trialBalances.entityId, entityIds)))
    : [];

  const tbIds = tbs.map((t) => t.id);
  const stats = tbIds.length
    ? await db
        .select({
          tbId: trialBalanceLines.trialBalanceId,
          lines: sql<number>`count(*)`.mapWith(Number),
          unmapped: sql<number>`count(*) filter (where ${entityAccounts.groupAccountId} is null)`.mapWith(Number),
          mapped: sql<number>`count(*) filter (where ${entityAccounts.groupAccountId} is not null)`.mapWith(Number),
          dr: sql<string>`coalesce(sum(${trialBalanceLines.debit}), 0)`,
          cr: sql<string>`coalesce(sum(${trialBalanceLines.credit}), 0)`,
        })
        .from(trialBalanceLines)
        .innerJoin(entityAccounts, eq(entityAccounts.id, trialBalanceLines.entityAccountId))
        .where(inArray(trialBalanceLines.trialBalanceId, tbIds))
        .groupBy(trialBalanceLines.trialBalanceId)
    : [];

  const statsByTb = new Map(stats.map((s) => [s.tbId, s]));
  const tbByEntity = new Map(tbs.map((t) => [t.entityId, t]));

  const pipelineEntities: PipelineEntity[] = tree.map((e) => {
    const tb = tbByEntity.get(e.id);
    const s = tb ? statsByTb.get(tb.id) : undefined;
    const totalDebit = new Decimal(s?.dr ?? 0);
    const totalCredit = new Decimal(s?.cr ?? 0);
    const balanced = !!s && totalDebit.minus(totalCredit).abs().lte(0.01);
    const method = methodFromSource(tb?.source);
    const lines = s?.lines ?? 0;
    const unmapped = s?.unmapped ?? 0;
    return {
      id: e.id,
      code: e.code,
      name: e.name,
      currency: e.functionalCurrency,
      depth: e.depth,
      tbId: tb?.id ?? null,
      loadLabel: tb ? loadLabel(tb.id) : null,
      status: tb?.status ?? null,
      source: method,
      sourceLabel:
        method === "push" ? "API push" : method === "file" ? (tb?.fileName ?? "Excel / CSV") : "No load yet",
      fileName: tb?.fileName ?? null,
      uploaderName: tb?.uploaderName ?? null,
      updatedAt: tb?.updatedAt ?? null,
      lines,
      mapped: s?.mapped ?? 0,
      unmapped,
      totalDebit,
      totalCredit,
      balanced,
      stages: buildStages({
        hasTb: !!tb,
        lines,
        balanced,
        unmapped,
        status: tb?.status ?? null,
      }),
    };
  });

  const rates = await db
    .select({ currency: fxRates.currency, closing: fxRates.closing })
    .from(fxRates)
    .where(eq(fxRates.periodId, period.id));
  const rateByCcy = new Map(rates.map((r) => [r.currency, new Decimal(r.closing)]));

  const commonRaw = tbIds.length
    ? await db
        .select({
          tbId: trialBalanceLines.trialBalanceId,
          entityId: entities.id,
          entityCode: entities.code,
          entityName: entities.name,
          currency: entities.functionalCurrency,
          source: trialBalances.source,
          accountCode: entityAccounts.code,
          accountName: entityAccounts.name,
          debit: trialBalanceLines.debit,
          credit: trialBalanceLines.credit,
          mapped: entityAccounts.groupAccountId,
        })
        .from(trialBalanceLines)
        .innerJoin(trialBalances, eq(trialBalances.id, trialBalanceLines.trialBalanceId))
        .innerJoin(entities, eq(entities.id, trialBalances.entityId))
        .innerJoin(entityAccounts, eq(entityAccounts.id, trialBalanceLines.entityAccountId))
        .where(inArray(trialBalanceLines.trialBalanceId, tbIds))
        .orderBy(entities.code, entityAccounts.code)
        .limit(500)
    : [];

  const commonRows: CommonTbRow[] = commonRaw.map((r) => {
    const local = new Decimal(r.debit).minus(r.credit);
    let groupAmount: Decimal | null = null;
    if (r.currency === presentationCurrency) groupAmount = local;
    else {
      const rate = rateByCcy.get(r.currency);
      if (rate) groupAmount = local.mul(rate);
    }
    return {
      tbId: r.tbId,
      loadLabel: loadLabel(r.tbId),
      entityCode: r.entityCode,
      entityName: r.entityName,
      periodLabel: plabel,
      source: methodFromSource(r.source),
      accountCode: r.accountCode,
      accountName: r.accountName,
      localAmount: local,
      currency: r.currency,
      groupAmount,
      mapped: !!r.mapped,
    };
  });

  const uploads = await db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.orgId, orgId), eq(auditLog.action, "tb.uploaded")))
    .orderBy(desc(auditLog.id))
    .limit(40);

  const history: LoadHistoryRow[] = uploads.map((row) => {
    const d = (row.details ?? {}) as Record<string, unknown>;
    const source = typeof d.source === "string" ? d.source : "upload";
    const method = methodFromSource(source);
    const code = typeof d.code === "string" ? d.code : "—";
    const lines = typeof d.lines === "number" ? d.lines : null;
    const file = typeof d.file === "string" ? d.file : typeof d.fileName === "string" ? d.fileName : null;
    const tbId = row.targetId;
    return {
      id: row.id,
      loadLabel: tbId ? loadLabel(tbId) : `AUD-${row.id}`,
      entityCode: code,
      method,
      records: lines,
      status: "Loaded",
      at: row.createdAt,
      userEmail: row.userEmail,
      fileName: file,
      tbId,
    };
  });

  const [tokenCount] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(apiTokens)
    .where(
      and(
        eq(apiTokens.orgId, orgId),
        isNull(apiTokens.revokedAt),
        sql`'tb.write' = any(${apiTokens.scopes})`,
      ),
    );

  const accountsInStore = pipelineEntities.reduce((s, e) => s + e.lines, 0);

  const focusKey = focusEntityKey?.trim();
  const focus =
    (focusKey
      ? pipelineEntities.find(
          (e) =>
            e.id === focusKey || e.code.toUpperCase() === focusKey.toUpperCase(),
        )
      : null) ??
    pipelineEntities.find((e) => e.tbId) ??
    pipelineEntities[0] ??
    null;

  let focusLines: DataPipelineBundle["focusLines"] = [];
  if (focus?.tbId) {
    const rows = await db
      .select({
        code: entityAccounts.code,
        name: entityAccounts.name,
        debit: trialBalanceLines.debit,
        credit: trialBalanceLines.credit,
        mapped: entityAccounts.groupAccountId,
      })
      .from(trialBalanceLines)
      .innerJoin(entityAccounts, eq(entityAccounts.id, trialBalanceLines.entityAccountId))
      .where(eq(trialBalanceLines.trialBalanceId, focus.tbId))
      .orderBy(entityAccounts.code)
      .limit(40);
    focusLines = rows.map((r) => ({
      code: r.code,
      name: r.name,
      debit: r.debit,
      credit: r.credit,
      mapped: !!r.mapped,
    }));
  }

  return {
    entities: pipelineEntities,
    commonRows,
    history,
    pushTokensActive: tokenCount.n,
    accountsInStore,
    focus,
    focusLines,
  };
}
