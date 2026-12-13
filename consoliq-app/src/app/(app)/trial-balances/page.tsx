import { and, asc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Download, MessageSquareWarning } from "lucide-react";
import { UploadEntryButton } from "./upload-entry";
import { db } from "@/db";
import { entities, entityAccounts, groupAccounts, trialBalanceLines, trialBalances, user } from "@/db/schema";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Card } from "@/components/ui/card";
import { buildGroupTree, flattenTree } from "@/lib/group";
import { formatDateTime, periodLabel } from "@/lib/format";
import { can, canBypassSoD } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/periods";
import { getT } from "@/i18n/get-locale";
import { canAccessEntity, requirePage } from "@/lib/session";
import { CompanyTabs } from "./company-tabs";
import { TbStatusBadge } from "./status-badge";
import { UploadDialog } from "./upload-dialog";
import { LinesTable } from "./[id]/lines-table";
import { TbActions } from "./[id]/tb-actions";

export default async function TrialBalancesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const { t } = await getT();
  const params = await searchParams;
  const { period: requested, entity: entityFilter } = params;
  const { periods, selected } = await resolvePeriod(current.orgId, requested);

  if (!selected) {
    return (
      <>
        <PageHeader
          eyebrow={t("pages.closeEyebrow")}
          title={t("pages.tbTitle")}
          description={t("pages.tbDesc")}
          actions={
            <a
              href="/api/templates/trial-balance"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-2.5 text-sm font-medium hover:bg-muted"
            >
              <Download className="size-4" />
              Template
            </a>
          }
        />
        <NoPeriod />
      </>
    );
  }

  const entityRows = await db
    .select()
    .from(entities)
    .where(and(eq(entities.orgId, current.orgId), eq(entities.active, true)));
  const visible = flattenTree(buildGroupTree(entityRows)).filter((e) => canAccessEntity(current, e.id));

  const uploader = alias(user, "uploader");
  const submitter = alias(user, "submitter");
  const reviewer = alias(user, "reviewer");
  const tbs = visible.length
    ? await db
        .select({
          id: trialBalances.id,
          entityId: trialBalances.entityId,
          status: trialBalances.status,
          fileName: trialBalances.fileName,
          updatedAt: trialBalances.updatedAt,
          uploadedBy: trialBalances.uploadedBy,
          submittedBy: trialBalances.submittedBy,
          submittedAt: trialBalances.submittedAt,
          reviewedAt: trialBalances.reviewedAt,
          reviewComment: trialBalances.reviewComment,
          uploaderName: uploader.name,
          submitterName: submitter.name,
          reviewerName: reviewer.name,
        })
        .from(trialBalances)
        .leftJoin(uploader, eq(uploader.id, trialBalances.uploadedBy))
        .leftJoin(submitter, eq(submitter.id, trialBalances.submittedBy))
        .leftJoin(reviewer, eq(reviewer.id, trialBalances.reviewedBy))
        .where(
          and(
            eq(trialBalances.periodId, selected.id),
            inArray(
              trialBalances.entityId,
              visible.map((e) => e.id),
            ),
          ),
        )
    : [];

  const tbByEntity = new Map(tbs.map((t) => [t.entityId, t]));
  const canUpload = can(current.role, "tb.upload") && selected.status === "open";

  const active =
    (typeof entityFilter === "string"
      ? visible.find((e) => e.id === entityFilter || e.code.toUpperCase() === entityFilter.toUpperCase())
      : null) ??
    visible[0] ??
    null;

  const companyTabs = visible.map((e) => {
    const tb = tbByEntity.get(e.id);
    return {
      id: e.id,
      code: e.code,
      name: e.name,
      depth: e.depth,
      tbId: tb?.id ?? null,
      status: tb?.status ?? null,
    };
  });

  const activeTb = active ? (tbByEntity.get(active.id) ?? null) : null;

  const partner = alias(entities, "partner");

  const [lines, accounts] = await Promise.all([
    activeTb
      ? db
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
          .where(eq(trialBalanceLines.trialBalanceId, activeTb.id))
          .orderBy(asc(entityAccounts.code), asc(trialBalanceLines.sourceRow))
      : Promise.resolve([]),
    db
      .select({
        id: groupAccounts.id,
        code: groupAccounts.code,
        name: groupAccounts.name,
        type: groupAccounts.type,
        isIntercompany: groupAccounts.isIntercompany,
      })
      .from(groupAccounts)
      .where(eq(groupAccounts.orgId, current.orgId))
      .orderBy(asc(groupAccounts.code)),
  ]);

  const periodOpen = selected.status === "open";
  const editable = Boolean(
    activeTb && periodOpen && (activeTb.status === "draft" || activeTb.status === "rejected"),
  );
  const isPreparer = Boolean(
    activeTb && (activeTb.uploadedBy === current.id || activeTb.submittedBy === current.id),
  );
  const accountIds = new Set(lines.map((l) => l.accountId));
  const mappedIds = new Set(lines.filter((l) => l.groupAccountId).map((l) => l.accountId));

  return (
    <>
      <PageHeader
        eyebrow={t("pages.closeEyebrow")}
        title={t("pages.tbTitle")}
        description={t("pages.tbDesc")}
        actions={
          <>
            <a
              href="/api/templates/trial-balance"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-2.5 text-sm font-medium hover:bg-muted"
            >
              <Download className="size-4" />
              Template
            </a>
            <PeriodPicker
              periods={periods.map((p) => ({ id: p.id, label: periodLabel(p), locked: p.status === "locked" }))}
              selectedId={selected.id}
            />
            {canUpload && (
              <UploadEntryButton
                periodId={selected.id}
                periodLabel={periodLabel(selected)}
                entities={visible.map((e) => ({
                  id: e.id,
                  code: e.code,
                  name: e.name,
                  status: tbByEntity.get(e.id)?.status ?? "none",
                }))}
              />
            )}
          </>
        }
      />

      {visible.length === 0 ? (
        <Card className="items-center gap-3 py-16 text-center">
          <p className="font-medium">No entities available to you</p>
          <p className="text-sm text-muted-foreground">Add companies under Group structure first.</p>
        </Card>
      ) : (
        <>
          <CompanyTabs periodId={selected.id} companies={companyTabs} activeEntityId={active?.id ?? null} />

          {active && activeTb && (
            <>
              <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="mb-1.5 text-xs font-semibold tracking-wider text-primary uppercase">
                    {periodLabel(selected)} · {active.functionalCurrency}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-2xl font-semibold tracking-tight">
                      <span className="font-mono text-lg text-muted-foreground">{active.code}</span> {active.name}
                    </h2>
                    <TbStatusBadge status={activeTb.status} />
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {activeTb.fileName} · uploaded by {activeTb.uploaderName} · {formatDateTime(activeTb.updatedAt)}
                    {activeTb.submitterName && activeTb.submittedAt && ` · submitted by ${activeTb.submitterName}`}
                    {activeTb.reviewerName &&
                      activeTb.reviewedAt &&
                      ` · reviewed by ${activeTb.reviewerName} ${formatDateTime(activeTb.reviewedAt)}`}
                  </p>
                </div>
                <TbActions
                  tbId={activeTb.id}
                  status={activeTb.status}
                  periodOpen={periodOpen}
                  canSubmit={can(current.role, "tb.submit") && editable}
                  canReview={
                    can(current.role, "tb.review") && periodOpen && (!isPreparer || canBypassSoD(current.role))
                  }
                  unmapped={accountIds.size - mappedIds.size}
                />
              </div>

              {activeTb.status === "rejected" && activeTb.reviewComment && (
                <div className="mb-6 flex gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
                  <MessageSquareWarning className="size-5 shrink-0 text-destructive" />
                  <div>
                    <p className="font-medium text-destructive">Returned by {activeTb.reviewerName}</p>
                    <p className="mt-0.5">{activeTb.reviewComment}</p>
                  </div>
                </div>
              )}

              <LinesTable
                tbId={activeTb.id}
                canEditValues={editable && can(current.role, "tb.upload")}
                lines={lines.map((l) => ({ ...l, groupIsIc: l.groupIsIc ?? false }))}
                accounts={accounts}
              />
            </>
          )}

          {active && !activeTb && (
            <Card className="items-center gap-3 py-16 text-center">
              <p className="font-medium">
                No trial balance for {active.code} · {active.name}
              </p>
              <p className="max-w-md text-sm text-muted-foreground">
                Upload this entity&apos;s closing trial balance for {periodLabel(selected)}.
              </p>
              {canUpload && (
                <UploadDialog
                  entityId={active.id}
                  entityLabel={`${active.code} — ${active.name}`}
                  periodId={selected.id}
                  periodLabel={periodLabel(selected)}
                  replacing={false}
                  triggerLabel="Upload"
                />
              )}
            </Card>
          )}
        </>
      )}
    </>
  );
}