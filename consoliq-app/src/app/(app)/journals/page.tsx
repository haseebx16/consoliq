import Link from "next/link";
import { redirect } from "next/navigation";
import Decimal from "decimal.js";
import { and, asc, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Download, MessageSquareWarning, Plus } from "lucide-react";
import { db } from "@/db";
import { entities, groupAccounts, journalLines, journals, user } from "@/db/schema";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatAmount, formatDateTime, periodLabel } from "@/lib/format";
import { can, canBypassSoD } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/periods";
import { getT } from "@/i18n/get-locale";
import { requirePage } from "@/lib/session";
import { JournalActions } from "./[id]/journal-actions";
import { JournalForm } from "./journal-form";
import { JournalStatusBadge } from "./status-badge";
import { cn } from "@/lib/utils";

export default async function JournalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const { t } = await getT();
  const params = await searchParams;
  const { periods, selected } = await resolvePeriod(current.orgId, params.period);
  const canCreate = can(current.role, "journal.create");
  const creating = params.new === "1";
  const selectedId = typeof params.id === "string" ? params.id : undefined;

  const header = (
    <PageHeader
      eyebrow={t("pages.closeEyebrow")}
      title={t("nav.journals")}
      description={t("pages.journalsDesc")}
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

  const creator = alias(user, "creator");
  const reviewer = alias(user, "reviewer");
  const rows = await db
    .select({
      id: journals.id,
      number: journals.number,
      description: journals.description,
      status: journals.status,
      createdAt: journals.createdAt,
      createdBy: journals.createdBy,
      reviewComment: journals.reviewComment,
      reviewedAt: journals.reviewedAt,
      creatorName: creator.name,
      reviewerName: reviewer.name,
    })
    .from(journals)
    .leftJoin(creator, eq(creator.id, journals.createdBy))
    .leftJoin(reviewer, eq(reviewer.id, journals.reviewedBy))
    .where(and(eq(journals.orgId, current.orgId), eq(journals.periodId, selected.id)))
    .orderBy(desc(journals.number));

  if (!creating && !selectedId && rows[0]) {
    redirect(`/journals?period=${selected.id}&id=${rows[0].id}`);
  }

  const active = creating ? undefined : rows.find((r) => r.id === selectedId);
  const periodOpen = selected.status === "open";
  const needChart = creating || (active && (active.status === "draft" || active.status === "rejected"));

  const [accounts, entityRows, lines] = await Promise.all([
    needChart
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
    needChart
      ? db
          .select({ id: entities.id, code: entities.code, name: entities.name })
          .from(entities)
          .where(eq(entities.orgId, current.orgId))
          .orderBy(asc(entities.code))
      : Promise.resolve([]),
    active
      ? db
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
          .where(eq(journalLines.journalId, active.id))
          .orderBy(asc(groupAccounts.code))
      : Promise.resolve([]),
  ]);

  const editable =
    Boolean(active) &&
    periodOpen &&
    (active!.status === "draft" || active!.status === "rejected") &&
    can(current.role, "journal.create") &&
    (active!.createdBy === current.id || current.role === "admin" || current.role === "controller");

  const isCreator = active?.createdBy === current.id;
  const totalDr = lines.reduce((s, l) => s.plus(l.debit), new Decimal(0));
  const totalCr = lines.reduce((s, l) => s.plus(l.credit), new Decimal(0));
  const ccy = current.presentationCurrency;
  const newHref = `/journals?period=${selected.id}&new=1`;

  return (
    <>
      {header}
      <div className="grid items-start gap-6 lg:grid-cols-[13.5rem_1fr]">
        <Card className="gap-0 p-0">
          <div className="border-b px-3 py-3">
            <h2 className="text-sm font-semibold">Entries</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{rows.length} in this period</p>
          </div>
          <nav className="max-h-[min(36rem,calc(100vh-18rem))] space-y-1 overflow-y-auto p-2">
            {rows.length === 0 && (
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">No adjustments yet.</p>
            )}
            {rows.map((r) => {
              const href = `/journals?period=${selected.id}&id=${r.id}`;
              const on = r.id === active?.id && !creating;
              return (
                <Link
                  key={r.id}
                  href={href}
                  className={cn(
                    "block rounded-lg px-2.5 py-2.5 transition-colors",
                    on ? "bg-muted" : "hover:bg-muted/60",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-mono text-[11px] text-muted-foreground">
                      GJ-{String(r.number).padStart(4, "0")}
                    </p>
                    <JournalStatusBadge status={r.status} />
                  </div>
                  <p className="mt-1 text-sm font-medium leading-snug">{r.description}</p>
                </Link>
              );
            })}
          </nav>
          {canCreate && periodOpen && (
            <div className="border-t p-3">
              <Link
                href={newHref}
                className={cn(
                  "flex h-10 items-center justify-center gap-1.5 rounded-lg border text-sm font-medium transition-colors",
                  creating ? "border-primary bg-primary/5 text-primary" : "hover:bg-muted",
                )}
              >
                <Plus className="size-4" />
                New entry
              </Link>
            </div>
          )}
        </Card>

        <Card className="gap-0 overflow-hidden p-0">
          {creating ? (
            accounts.length === 0 ? (
              <p className="p-8 text-sm text-muted-foreground">
                Set up the group chart of accounts before posting journals.{" "}
                <Link href="/accounts" className="text-primary hover:underline">
                  Go to chart of accounts
                </Link>
              </p>
            ) : (
              <JournalForm
                periodId={selected.id}
                accounts={accounts}
                entities={entityRows}
                presentation={ccy}
              />
            )
          ) : !active ? (
            <div className="px-8 py-16 text-center">
              <p className="font-medium">No adjustment selected</p>
              <p className="mt-1 text-sm text-muted-foreground">Pick an entry on the left, or create a new one.</p>
            </div>
          ) : (
            <>
              {!editable && (
                <EditorMeta
                  title={`GJ-${String(active.number).padStart(4, "0")}`}
                  subtitle={active.description}
                  status={active.status}
                  preparedBy={active.creatorName}
                  preparedAt={formatDateTime(active.createdAt)}
                  actions={
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`/api/journals/${active.id}/export`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-2.5 text-sm font-medium hover:bg-muted"
                      >
                        <Download className="size-4" />
                        Export
                      </a>
                      <JournalActions
                        journalId={active.id}
                        periodId={selected.id}
                        status={active.status}
                        periodOpen={periodOpen}
                        canSubmit={false}
                        canReview={
                          can(current.role, "journal.review") &&
                          periodOpen &&
                          (!isCreator || canBypassSoD(current.role))
                        }
                        canDelete={false}
                      />
                    </div>
                  }
                />
              )}
              {active.status === "rejected" && active.reviewComment && (
                <div className="mx-6 mt-4 flex gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
                  <MessageSquareWarning className="size-5 shrink-0 text-destructive" />
                  <div>
                    <p className="font-medium text-destructive">Returned by {active.reviewerName}</p>
                    <p className="mt-0.5">{active.reviewComment}</p>
                  </div>
                </div>
              )}
              {editable ? (
                <JournalForm
                  periodId={selected.id}
                  accounts={accounts}
                  entities={entityRows}
                  presentation={ccy}
                  extraActions={
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`/api/journals/${active.id}/export`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-2.5 text-sm font-medium hover:bg-muted"
                      >
                        <Download className="size-4" />
                        Export
                      </a>
                      <JournalActions
                        journalId={active.id}
                        periodId={selected.id}
                        status={active.status}
                        periodOpen={periodOpen}
                        canSubmit={editable}
                        canReview={false}
                        canDelete={editable && (isCreator || current.role === "admin")}
                      />
                    </div>
                  }
                  journal={{
                    id: active.id,
                    description: active.description,
                    lines: lines.map((l) => ({
                      groupAccountId: l.groupAccountId,
                      entityId: l.entityId,
                      debit: l.debit,
                      credit: l.credit,
                      memo: l.memo,
                    })),
                  }}
                />
              ) : (
                <ReadOnlyLines lines={lines} totalDr={totalDr} totalCr={totalCr} presentation={ccy} />
              )}
            </>
          )}
        </Card>
      </div>
    </>
  );
}

function EditorMeta({
  title,
  subtitle,
  status,
  preparedBy,
  preparedAt,
  actions,
}: {
  title: string;
  subtitle?: string;
  status: "draft" | "submitted" | "approved" | "rejected";
  preparedBy: string | null;
  preparedAt?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b px-6 py-5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          <JournalStatusBadge status={status} />
        </div>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
        {preparedBy && (
          <p className="mt-1 text-xs text-muted-foreground">
            Prepared by {preparedBy}
            {preparedAt ? ` · ${preparedAt}` : ""}
          </p>
        )}
      </div>
      {actions}
    </div>
  );
}

function ReadOnlyLines({
  lines,
  totalDr,
  totalCr,
  presentation,
}: {
  lines: {
    id: string;
    code: string;
    name: string;
    entityCode: string | null;
    debit: string;
    credit: string;
    memo: string | null;
  }[];
  totalDr: Decimal;
  totalCr: Decimal;
  presentation: string;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="ps-6">Entity</TableHead>
          <TableHead>Account</TableHead>
          <TableHead>Description</TableHead>
          <TableHead className="text-right">Debit</TableHead>
          <TableHead className="pe-6 text-right">Credit</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {lines.map((l) => (
          <TableRow key={l.id}>
            <TableCell className="ps-6 font-mono text-xs">{l.entityCode ?? "Group"}</TableCell>
            <TableCell>
              <span className="font-mono text-xs text-muted-foreground">{l.code}</span> {l.name}
            </TableCell>
            <TableCell className="text-muted-foreground">{l.memo || "—"}</TableCell>
            <TableCell className="text-right tabular-nums">{Number(l.debit) ? formatAmount(l.debit) : ""}</TableCell>
            <TableCell className="pe-6 text-right tabular-nums">
              {Number(l.credit) ? formatAmount(l.credit) : ""}
            </TableCell>
          </TableRow>
        ))}
        <TableRow className="bg-muted/40 font-medium">
          <TableCell colSpan={3} className="ps-6">
            Total ({presentation})
          </TableCell>
          <TableCell className="text-right tabular-nums">{formatAmount(totalDr)}</TableCell>
          <TableCell className="pe-6 text-right tabular-nums">{formatAmount(totalCr)}</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}
