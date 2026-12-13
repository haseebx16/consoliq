import Link from "next/link";
import { and, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ArrowRight, Download } from "lucide-react";
import { UploadEntryButton } from "./upload-entry";
import { db } from "@/db";
import { entities, entityAccounts, trialBalanceLines, trialBalances, user } from "@/db/schema";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { buildGroupTree, flattenTree } from "@/lib/group";
import { formatAmount, formatDateTime, periodLabel } from "@/lib/format";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/periods";
import { canAccessEntity, requirePage } from "@/lib/session";
import { CompanyTabs } from "./company-tabs";
import { TbStatusBadge } from "./status-badge";
import { UploadDialog } from "./upload-dialog";

export default async function TrialBalancesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const params = await searchParams;
  const { period: requested, entity: entityFilter } = params;
  const { periods, selected } = await resolvePeriod(current.orgId, requested);

  if (!selected) {
    return (
      <>
        <PageHeader
          eyebrow="Close"
          title="Trial balances"
          description="Upload each entity's closing trial balance. Local accounts from the file map into the group chart, then FX translation runs on consolidate."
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
  const tbs = visible.length
    ? await db
        .select({
          id: trialBalances.id,
          entityId: trialBalances.entityId,
          status: trialBalances.status,
          fileName: trialBalances.fileName,
          updatedAt: trialBalances.updatedAt,
          uploaderName: uploader.name,
        })
        .from(trialBalances)
        .leftJoin(uploader, eq(uploader.id, trialBalances.uploadedBy))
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

  const stats = tbs.length
    ? await db
        .select({
          tbId: trialBalanceLines.trialBalanceId,
          lines: sql<number>`count(*)`.mapWith(Number),
          unmapped: sql<number>`count(*) filter (where ${entityAccounts.groupAccountId} is null)`.mapWith(Number),
          dr: sql<string>`coalesce(sum(${trialBalanceLines.debit}), 0)`,
        })
        .from(trialBalanceLines)
        .innerJoin(entityAccounts, eq(entityAccounts.id, trialBalanceLines.entityAccountId))
        .where(
          inArray(
            trialBalanceLines.trialBalanceId,
            tbs.map((t) => t.id),
          ),
        )
        .groupBy(trialBalanceLines.trialBalanceId)
    : [];

  const tbByEntity = new Map(tbs.map((t) => [t.entityId, t]));
  const statsByTb = new Map(stats.map((s) => [s.tbId, s]));
  const canUpload = can(current.role, "tb.upload") && selected.status === "open";
  const uploaded = tbs.length;
  const approved = tbs.filter((t) => t.status === "approved").length;

  const entityKey =
    typeof entityFilter === "string"
      ? visible.find((e) => e.id === entityFilter || e.code.toUpperCase() === entityFilter.toUpperCase())?.id
      : null;
  const shown = entityKey ? visible.filter((e) => e.id === entityKey) : visible;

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

  return (
    <>
      <PageHeader
        eyebrow="Close"
        title="Trial balances"
        description="Upload each entity's closing trial balance. Local accounts from the file map into the group chart, then FX translation runs on consolidate."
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

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Summary label="Uploaded" value={`${uploaded} / ${visible.length}`} />
        <Summary label="Awaiting review" value={String(tbs.filter((t) => t.status === "submitted").length)} />
        <Summary label="Approved" value={`${approved} / ${visible.length}`} />
      </div>

      <CompanyTabs
        periodId={selected.id}
        companies={companyTabs}
        activeEntityId={entityKey}
        mode="list"
      />

      <Card className="gap-0 p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="ps-4">Entity</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Lines</TableHead>
              <TableHead className="text-right">Unmapped local</TableHead>
              <TableHead className="text-right">Total debits</TableHead>
              <TableHead>Last upload</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  No entities available to you. Add companies under Group structure first.
                </TableCell>
              </TableRow>
            )}
            {shown.map((e) => {
              const tb = tbByEntity.get(e.id);
              const s = tb ? statsByTb.get(tb.id) : undefined;
              const editable = !tb || tb.status === "draft" || tb.status === "rejected";
              return (
                <TableRow key={e.id}>
                  <TableCell className="ps-4">
                    <div className="flex items-center gap-2" style={{ paddingInlineStart: `${e.depth}rem` }}>
                      <span className="font-mono text-xs text-muted-foreground">{e.code}</span>
                      <span className="font-medium">{e.name}</span>
                      <span className="text-xs text-muted-foreground">{e.functionalCurrency}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <TbStatusBadge status={tb?.status ?? null} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{s?.lines ?? "—"}</TableCell>
                  <TableCell className={`text-right tabular-nums ${s?.unmapped ? "font-medium text-amber-600" : ""}`}>
                    {s ? s.unmapped : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{s ? formatAmount(s.dr) : "—"}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {tb ? (
                      <>
                        <div className="max-w-48 truncate">{tb.fileName}</div>
                        <div className="text-xs">
                          {tb.uploaderName} · {formatDateTime(tb.updatedAt)}
                        </div>
                      </>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {canUpload && editable && (
                        <UploadDialog
                          entityId={e.id}
                          entityLabel={`${e.code} — ${e.name}`}
                          periodId={selected.id}
                          periodLabel={periodLabel(selected)}
                          replacing={Boolean(tb)}
                        />
                      )}
                      {tb && (
                        <Link
                          href={`/trial-balances/${tb.id}`}
                          className="inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-sm font-medium text-primary hover:bg-muted"
                        >
                          {s?.unmapped ? "Map local accounts" : "Open"} <ArrowRight className="size-3.5" />
                        </Link>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <Card size="sm" className="px-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
    </Card>
  );
}
