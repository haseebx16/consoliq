import Link from "next/link";
import { notFound } from "next/navigation";
import Decimal from "decimal.js";
import { and, asc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ArrowLeft, MessageSquareWarning } from "lucide-react";
import { db } from "@/db";
import { entities, entityAccounts, groupAccounts, periods, trialBalanceLines, trialBalances, user } from "@/db/schema";
import { Card } from "@/components/ui/card";
import { formatAmount, formatDateTime, periodLabel } from "@/lib/format";
import { buildGroupTree, flattenTree } from "@/lib/group";
import { can, canBypassSoD } from "@/lib/permissions";
import { canAccessEntity, requirePage } from "@/lib/session";
import { CompanyTabs } from "../company-tabs";
import { TbStatusBadge } from "../status-badge";
import { LinesTable } from "./lines-table";
import { TbActions } from "./tb-actions";

export default async function TrialBalancePage({ params }: { params: Promise<{ id: string }> }) {
  const current = await requirePage("reports.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const uploader = alias(user, "uploader");
  const submitter = alias(user, "submitter");
  const reviewer = alias(user, "reviewer");
  const [row] = await db
    .select({
      tb: trialBalances,
      entity: entities,
      period: periods,
      uploaderName: uploader.name,
      submitterName: submitter.name,
      reviewerName: reviewer.name,
    })
    .from(trialBalances)
    .innerJoin(entities, eq(entities.id, trialBalances.entityId))
    .innerJoin(periods, eq(periods.id, trialBalances.periodId))
    .leftJoin(uploader, eq(uploader.id, trialBalances.uploadedBy))
    .leftJoin(submitter, eq(submitter.id, trialBalances.submittedBy))
    .leftJoin(reviewer, eq(reviewer.id, trialBalances.reviewedBy))
    .where(and(eq(trialBalances.id, id), eq(entities.orgId, current.orgId)));
  if (!row || !canAccessEntity(current, row.entity.id)) notFound();

  const partner = alias(entities, "partner");
  const [lines, accounts, orgEntities, periodTbs] = await Promise.all([
    db
      .select({
        id: trialBalanceLines.id,
        debit: trialBalanceLines.debit,
        credit: trialBalanceLines.credit,
        sourceRow: trialBalanceLines.sourceRow,
        partnerId: trialBalanceLines.counterpartyEntityId,
        partnerCode: partner.code,
        accountId: entityAccounts.id,
        code: entityAccounts.code,
        name: entityAccounts.name,
        groupAccountId: entityAccounts.groupAccountId,
        groupIsIc: groupAccounts.isIntercompany,
      })
      .from(trialBalanceLines)
      .innerJoin(entityAccounts, eq(entityAccounts.id, trialBalanceLines.entityAccountId))
      .leftJoin(groupAccounts, eq(groupAccounts.id, entityAccounts.groupAccountId))
      .leftJoin(partner, eq(partner.id, trialBalanceLines.counterpartyEntityId))
      .where(eq(trialBalanceLines.trialBalanceId, id))
      .orderBy(asc(entityAccounts.code), asc(trialBalanceLines.sourceRow)),
    db
      .select({ id: groupAccounts.id, code: groupAccounts.code, name: groupAccounts.name, type: groupAccounts.type, isIntercompany: groupAccounts.isIntercompany })
      .from(groupAccounts)
      .where(eq(groupAccounts.orgId, current.orgId))
      .orderBy(asc(groupAccounts.code)),
    db
      .select({ id: entities.id, code: entities.code, name: entities.name })
      .from(entities)
      .where(eq(entities.orgId, current.orgId))
      .orderBy(asc(entities.code)),
    db
      .select({
        id: trialBalances.id,
        entityId: trialBalances.entityId,
        status: trialBalances.status,
      })
      .from(trialBalances)
      .innerJoin(entities, eq(entities.id, trialBalances.entityId))
      .where(and(eq(trialBalances.periodId, row.period.id), eq(entities.orgId, current.orgId))),
  ]);

  const { tb, entity, period } = row;
  const totalDr = lines.reduce((s, l) => s.plus(l.debit), new Decimal(0));
  const totalCr = lines.reduce((s, l) => s.plus(l.credit), new Decimal(0));
  const diff = totalDr.minus(totalCr);
  const accountIds = new Set(lines.map((l) => l.accountId));
  const mappedIds = new Set(lines.filter((l) => l.groupAccountId).map((l) => l.accountId));
  const icWarnings = lines.filter((l) => (l.groupIsIc && !l.partnerId) || (l.partnerId && l.groupAccountId && !l.groupIsIc)).length;

  const periodOpen = period.status === "open";
  const editable = periodOpen && (tb.status === "draft" || tb.status === "rejected");
  const mappable = periodOpen && can(current.role, "tb.map");
  const isPreparer = tb.uploadedBy === current.id || tb.submittedBy === current.id;

  const tbByEntity = new Map(periodTbs.map((t) => [t.entityId, t]));
  const entityRows = await db
    .select()
    .from(entities)
    .where(and(eq(entities.orgId, current.orgId), eq(entities.active, true)));
  const companyTabs = flattenTree(buildGroupTree(entityRows))
    .filter((e) => canAccessEntity(current, e.id))
    .map((e) => {
      const t = tbByEntity.get(e.id);
      return {
        id: e.id,
        code: e.code,
        name: e.name,
        depth: e.depth,
        tbId: t?.id ?? null,
        status: t?.status ?? null,
      };
    });

  return (
    <>
      <Link href={`/trial-balances?period=${period.id}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Trial balances
      </Link>

      <CompanyTabs
        periodId={period.id}
        companies={companyTabs}
        activeEntityId={entity.id}
        mode="detail"
      />

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-1.5 text-xs font-semibold tracking-wider text-primary uppercase">
            {periodLabel(period)} · {entity.functionalCurrency}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">
              <span className="font-mono text-xl text-muted-foreground">{entity.code}</span> {entity.name}
            </h1>
            <TbStatusBadge status={tb.status} />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {tb.fileName} · uploaded by {row.uploaderName} · {formatDateTime(tb.updatedAt)}
            {row.submitterName && tb.submittedAt && ` · submitted by ${row.submitterName}`}
            {row.reviewerName && tb.reviewedAt && ` · reviewed by ${row.reviewerName} ${formatDateTime(tb.reviewedAt)}`}
          </p>
        </div>
        <TbActions
          tbId={tb.id}
          status={tb.status}
          periodOpen={periodOpen}
          canSubmit={can(current.role, "tb.submit") && editable}
          canMap={mappable}
          canReview={
            can(current.role, "tb.review") &&
            periodOpen &&
            (!isPreparer || canBypassSoD(current.role))
          }
          unmapped={accountIds.size - mappedIds.size}
        />
      </div>

      {tb.status === "rejected" && tb.reviewComment && (
        <div className="mb-6 flex gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <MessageSquareWarning className="size-5 shrink-0 text-destructive" />
          <div>
            <p className="font-medium text-destructive">Returned by {row.reviewerName}</p>
            <p className="mt-0.5">{tb.reviewComment}</p>
          </div>
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Total debits" value={formatAmount(totalDr)} />
        <Kpi label="Total credits" value={formatAmount(totalCr)} />
        <Kpi
          label="Difference"
          value={formatAmount(diff)}
          tone={diff.abs().gt(0.01) ? "bad" : "good"}
          hint={diff.abs().gt(0.01) ? "Does not balance" : "Balanced"}
        />
        <Kpi
          label="Accounts mapped"
          value={`${mappedIds.size} / ${accountIds.size}`}
          tone={mappedIds.size === accountIds.size ? "good" : "warn"}
          hint={icWarnings ? `${icWarnings} intercompany warning${icWarnings === 1 ? "" : "s"}` : "No intercompany warnings"}
        />
      </div>

      <LinesTable
        tbId={tb.id}
        editable={mappable}
        canEditValues={editable && (can(current.role, "tb.upload") || can(current.role, "tb.map"))}
        lines={lines.map((l) => ({ ...l, groupIsIc: l.groupIsIc ?? false }))}
        accounts={accounts}
        partners={orgEntities.filter((e) => e.id !== entity.id)}
      />
    </>
  );
}

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "good" | "bad" | "warn" }) {
  const color = tone === "bad" ? "text-destructive" : tone === "warn" ? "text-amber-600" : tone === "good" ? "text-primary" : "";
  return (
    <Card size="sm" className="px-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={`text-2xl font-semibold tabular-nums ${color}`}>{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}
