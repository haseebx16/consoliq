import Link from "next/link";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ArrowRight, Plus } from "lucide-react";
import { db } from "@/db";
import { journalLines, journals, user } from "@/db/schema";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatAmount, formatDateTime, periodLabel } from "@/lib/format";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/periods";
import { requirePage } from "@/lib/session";
import { JournalStatusBadge } from "./status-badge";

export default async function JournalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const { period: requested } = await searchParams;
  const { periods, selected } = await resolvePeriod(current.orgId, requested);
  const canCreate = can(current.role, "journal.create");

  const header = (
    <PageHeader
      eyebrow="Close"
      title="Group journals"
      description="Adjustment journals posted at group level after entity trial balances. Approved journals flow into the next consolidation run."
      actions={
        <>
          {selected && (
            <PeriodPicker
              periods={periods.map((p) => ({ id: p.id, label: periodLabel(p), locked: p.status === "locked" }))}
              selectedId={selected.id}
            />
          )}
          {selected && canCreate && selected.status === "open" && (
            <Link
              href={`/journals/new?period=${selected.id}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/80"
            >
              <Plus className="size-4" />
              New journal
            </Link>
          )}
        </>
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

  const creator = alias(user, "creator");
  const reviewer = alias(user, "reviewer");
  const rows = await db
    .select({
      id: journals.id,
      number: journals.number,
      description: journals.description,
      status: journals.status,
      createdAt: journals.createdAt,
      creatorName: creator.name,
      reviewerName: reviewer.name,
      reviewedAt: journals.reviewedAt,
    })
    .from(journals)
    .leftJoin(creator, eq(creator.id, journals.createdBy))
    .leftJoin(reviewer, eq(reviewer.id, journals.reviewedBy))
    .where(and(eq(journals.orgId, current.orgId), eq(journals.periodId, selected.id)))
    .orderBy(desc(journals.number));

  const totals =
    rows.length === 0
      ? []
      : await db
          .select({
            journalId: journalLines.journalId,
            debit: sql<string>`coalesce(sum(${journalLines.debit}), 0)`,
          })
          .from(journalLines)
          .where(
            inArray(
              journalLines.journalId,
              rows.map((r) => r.id),
            ),
          )
          .groupBy(journalLines.journalId);

  const debitById = new Map(totals.map((t) => [t.journalId, t.debit]));

  return (
    <>
      {header}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Summary label="Journals" value={String(rows.length)} />
        <Summary label="Awaiting review" value={String(rows.filter((r) => r.status === "submitted").length)} />
        <Summary label="Approved" value={String(rows.filter((r) => r.status === "approved").length)} />
      </div>
      <Card className="gap-0 p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-20 ps-4">#</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Prepared by</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  No journals in this period yet.
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="ps-4 font-mono text-xs">GJ-{String(r.number).padStart(4, "0")}</TableCell>
                <TableCell>
                  <div className="font-medium">{r.description}</div>
                  <div className="text-xs text-muted-foreground">{formatDateTime(r.createdAt)}</div>
                </TableCell>
                <TableCell>
                  <JournalStatusBadge status={r.status} />
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatAmount(debitById.get(r.id) ?? "0")}
                </TableCell>
                <TableCell className="text-sm">
                  <div>{r.creatorName}</div>
                  {r.reviewerName && (
                    <div className="text-xs text-muted-foreground">
                      Reviewed by {r.reviewerName}
                      {r.reviewedAt ? ` · ${formatDateTime(r.reviewedAt)}` : ""}
                    </div>
                  )}
                </TableCell>
                <TableCell>
                  <Link
                    href={`/journals/${r.id}`}
                    className="inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-sm font-medium text-primary hover:bg-muted"
                  >
                    Open <ArrowRight className="size-3.5" />
                  </Link>
                </TableCell>
              </TableRow>
            ))}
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
