import { Suspense } from "react";
import { and, desc, eq } from "drizzle-orm";
import { AlertTriangle, Play, RefreshCw } from "lucide-react";
import { db } from "@/db";
import { consolidationRuns, entities, fxRates, groupAccounts, trialBalances, user } from "@/db/schema";
import { ConsolidationMatrix, ALL_STATEMENT_TYPES } from "@/components/consolidation-matrix";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { REQUIRED_TAGS } from "@/lib/consolidation/engine";
import { formatDateTime, periodLabel } from "@/lib/format";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/periods";
import { getReconciliationMatrix } from "@/lib/reports";
import { getT } from "@/i18n/get-locale";
import { requirePage } from "@/lib/session";
import { RunControls } from "./run-controls";

export default async function ConsolidationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const { t } = await getT();
  const { period: requested, adj } = await searchParams;
  const includeUnapprovedJournals = adj === "1";
  const { periods, selected } = await resolvePeriod(current.orgId, requested);
  const canRun = can(current.role, "consolidation.run");

  const header = (
    <PageHeader
      eyebrow={t("pages.closeEyebrow")}
      title={t("pages.consTitle")}
      description={t("pages.consDesc")}
      actions={
        selected && (
          <PeriodPicker
            periods={periods.map((p) => ({ id: p.id, label: periodLabel(p), locked: p.status === "locked" }))}
            selectedId={selected.id}
          />
        )
      }
    />
  );
  if (!selected) {
    return (
      <>
        {header}
        <NoPeriod />
      </>
    );
  }

  const [entityRows, accounts, rates, tbs, latestRun] = await Promise.all([
    db.select().from(entities).where(and(eq(entities.orgId, current.orgId), eq(entities.active, true))),
    db.select().from(groupAccounts).where(eq(groupAccounts.orgId, current.orgId)),
    db.select().from(fxRates).where(eq(fxRates.periodId, selected.id)),
    db
      .select({ entityId: trialBalances.entityId, status: trialBalances.status })
      .from(trialBalances)
      .where(eq(trialBalances.periodId, selected.id)),
    db
      .select()
      .from(consolidationRuns)
      .where(and(eq(consolidationRuns.orgId, current.orgId), eq(consolidationRuns.periodId, selected.id)))
      .orderBy(desc(consolidationRuns.createdAt))
      .limit(1)
      .then((r) => r[0] ?? null),
  ]);

  const tagged = new Set(accounts.filter((a) => a.systemTag).map((a) => a.systemTag));
  const missingTags = REQUIRED_TAGS.filter((tag) => !tagged.has(tag));
  const foreign = [...new Set(entityRows.map((e) => e.functionalCurrency))].filter(
    (c) => c !== current.presentationCurrency,
  );
  const rateCcy = new Set(rates.map((r) => r.currency));
  const missingRates = foreign.filter((c) => !rateCcy.has(c));
  const tbByEntity = new Map(tbs.map((tb) => [tb.entityId, tb]));
  const approvedCount = entityRows.filter((e) => tbByEntity.get(e.id)?.status === "approved").length;
  const periodOpen = selected.status === "open";
  const ready =
    accounts.length > 0 && missingTags.length === 0 && missingRates.length === 0 && approvedCount > 0;

  let runByName: string | null = null;
  if (latestRun) {
    const [runner] = await db.select({ name: user.name }).from(user).where(eq(user.id, latestRun.runBy));
    runByName = runner?.name ?? null;
  }

  return (
    <>
      {header}

      <div className="mb-6 flex items-center gap-3 overflow-x-auto rounded-xl border bg-card px-4 py-2">
        {canRun && periodOpen ? (
          <RunControls periodId={selected.id} canFinal={ready} showRun />
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {periodOpen ? t("cons.onlyController") : t("cons.periodLocked")}
            </p>
            <RunControls periodId={selected.id} canFinal={false} showRun={false} />
          </>
        )}
        {latestRun && (
          <div className="ms-auto flex shrink-0 items-center gap-2 border-s ps-4 text-sm">
            <RefreshCw className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="whitespace-nowrap font-medium">{t("common.latest")}</span>
            {latestRun.preview ? <Badge variant="secondary">{t("common.preview")}</Badge> : <Badge>{t("common.final")}</Badge>}
            <span className="whitespace-nowrap text-xs text-muted-foreground">
              {runByName} · {formatDateTime(latestRun.createdAt)}
            </span>
          </div>
        )}
      </div>

      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-muted" />}>
        <ReportBody
          orgId={current.orgId}
          periodId={selected.id}
          period={periodLabel(selected)}
          currency={current.presentationCurrency}
          includeUnapprovedJournals={includeUnapprovedJournals}
        />
      </Suspense>
    </>
  );
}

async function ReportBody({
  orgId,
  periodId,
  period,
  currency,
  includeUnapprovedJournals,
}: {
  orgId: string;
  periodId: string;
  period: string;
  currency: string;
  includeUnapprovedJournals: boolean;
}) {
  const { t } = await getT();
  const matrix = await getReconciliationMatrix(orgId, periodId, currency, { includeUnapprovedJournals });

  if (!matrix) {
    return (
      <Card className="items-center gap-3 py-16 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
          <Play className="size-6" />
        </div>
        <p className="font-medium">{t("cons.emptyTitle")}</p>
        <p className="mx-auto max-w-md text-sm text-muted-foreground">{t("cons.emptyBody")}</p>
      </Card>
    );
  }

  return (
    <>
      {matrix.run.warnings?.length ? (
        <Card className="mb-6 border-amber-200 bg-amber-50/50">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base text-amber-800">
              <AlertTriangle className="size-4" />
              {t("cons.warnings")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-inside list-disc space-y-1 text-sm text-amber-900">
              {(matrix.run.warnings as string[]).map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      <ConsolidationMatrix
        period={period}
        currency={currency}
        entities={matrix.entities}
        rows={matrix.rows}
        runId={matrix.run.id}
        sectionTypes={ALL_STATEMENT_TYPES}
      />
    </>
  );
}
