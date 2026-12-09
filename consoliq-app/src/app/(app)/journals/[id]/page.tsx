import Link from "next/link";
import { notFound } from "next/navigation";
import Decimal from "decimal.js";
import { and, asc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ArrowLeft, Download, MessageSquareWarning, Pencil } from "lucide-react";
import { db } from "@/db";
import { entities, groupAccounts, journalLines, journals, periods, user } from "@/db/schema";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatAmount, formatDateTime, periodLabel } from "@/lib/format";
import { can, canBypassSoD } from "@/lib/permissions";
import { requirePage } from "@/lib/session";
import { JournalForm } from "../journal-form";
import { JournalStatusBadge } from "../status-badge";
import { JournalActions } from "./journal-actions";

export default async function JournalDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const current = await requirePage("reports.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const creator = alias(user, "creator");
  const reviewer = alias(user, "reviewer");
  const [row] = await db
    .select({
      journal: journals,
      period: periods,
      creatorName: creator.name,
      reviewerName: reviewer.name,
    })
    .from(journals)
    .innerJoin(periods, eq(periods.id, journals.periodId))
    .leftJoin(creator, eq(creator.id, journals.createdBy))
    .leftJoin(reviewer, eq(reviewer.id, journals.reviewedBy))
    .where(and(eq(journals.id, id), eq(journals.orgId, current.orgId)));
  if (!row) notFound();

  const { journal, period } = row;
  const editable =
    period.status === "open" &&
    (journal.status === "draft" || journal.status === "rejected") &&
    can(current.role, "journal.create") &&
    (journal.createdBy === current.id || current.role === "admin" || current.role === "controller");

  const [lines, accounts, entityRows] = await Promise.all([
    db
      .select({
        id: journalLines.id,
        debit: journalLines.debit,
        credit: journalLines.credit,
        memo: journalLines.memo,
        groupAccountId: journalLines.groupAccountId,
        entityId: journalLines.entityId,
        code: groupAccounts.code,
        name: groupAccounts.name,
        entityCode: entities.code,
      })
      .from(journalLines)
      .innerJoin(groupAccounts, eq(groupAccounts.id, journalLines.groupAccountId))
      .leftJoin(entities, eq(entities.id, journalLines.entityId))
      .where(eq(journalLines.journalId, id))
      .orderBy(asc(groupAccounts.code)),
    editable
      ? db
          .select({
            id: groupAccounts.id,
            code: groupAccounts.code,
            name: groupAccounts.name,
            type: groupAccounts.type,
          })
          .from(groupAccounts)
          .where(eq(groupAccounts.orgId, current.orgId))
          .orderBy(asc(groupAccounts.code))
      : Promise.resolve([]),
    editable
      ? db
          .select({ id: entities.id, code: entities.code, name: entities.name })
          .from(entities)
          .where(eq(entities.orgId, current.orgId))
          .orderBy(asc(entities.code))
      : Promise.resolve([]),
  ]);

  const totalDr = lines.reduce((s, l) => s.plus(l.debit), new Decimal(0));
  const totalCr = lines.reduce((s, l) => s.plus(l.credit), new Decimal(0));
  const isCreator = journal.createdBy === current.id;

  return (
    <>
      <Link
        href={`/journals?period=${period.id}`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Journals
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-1.5 text-xs font-semibold tracking-wider text-primary uppercase">
            {periodLabel(period)} · GJ-{String(journal.number).padStart(4, "0")}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">{journal.description}</h1>
            <JournalStatusBadge status={journal.status} />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Prepared by {row.creatorName} · {formatDateTime(journal.createdAt)}
            {row.reviewerName && journal.reviewedAt
              ? ` · reviewed by ${row.reviewerName} ${formatDateTime(journal.reviewedAt)}`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/journals/${journal.id}/export`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-2.5 text-sm font-medium hover:bg-muted"
          >
            <Download className="size-4" />
            ERP export
          </a>
          <JournalActions
            journalId={journal.id}
            status={journal.status}
            periodOpen={period.status === "open"}
            canSubmit={editable}
            canReview={
              can(current.role, "journal.review") &&
              period.status === "open" &&
              (!isCreator || canBypassSoD(current.role))
            }
            canDelete={editable && (isCreator || current.role === "admin")}
          />
        </div>
      </div>

      {journal.status === "rejected" && journal.reviewComment && (
        <div className="mb-6 flex gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <MessageSquareWarning className="size-5 shrink-0 text-destructive" />
          <div>
            <p className="font-medium text-destructive">Returned by {row.reviewerName}</p>
            <p className="mt-0.5">{journal.reviewComment}</p>
          </div>
        </div>
      )}

      {editable ? (
        <>
          <p className="mb-3 flex items-center gap-1.5 text-sm text-muted-foreground">
            <Pencil className="size-3.5" /> Editing draft
          </p>
          <JournalForm
            periodId={period.id}
            accounts={accounts}
            entities={entityRows}
            journal={{
              id: journal.id,
              description: journal.description,
              lines: lines.map((l) => ({
                groupAccountId: l.groupAccountId,
                entityId: l.entityId,
                debit: l.debit,
                credit: l.credit,
                memo: l.memo,
              })),
            }}
          />
        </>
      ) : (
        <Card className="gap-0 p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-4">Account</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead className="text-right">Debit</TableHead>
                <TableHead className="text-right">Credit</TableHead>
                <TableHead>Memo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="ps-4">
                    <span className="font-mono text-xs text-muted-foreground">{l.code}</span> {l.name}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{l.entityCode ?? "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {Number(l.debit) ? formatAmount(l.debit) : ""}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {Number(l.credit) ? formatAmount(l.credit) : ""}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{l.memo}</TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-muted/40 font-medium">
                <TableCell colSpan={2} className="ps-4">
                  Totals
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatAmount(totalDr)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatAmount(totalCr)}</TableCell>
                <TableCell />
              </TableRow>
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}
