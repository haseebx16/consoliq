import { and, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ClipboardCheck, Inbox } from "lucide-react";
import { db } from "@/db";
import { aiNotes, entities, groupAccounts, journals, periods, trialBalances, user } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, periodLabel } from "@/lib/format";
import { can, canBypassSoD } from "@/lib/permissions";
import { requirePage } from "@/lib/session";
import { ReviewItemActions } from "./review-actions";

export default async function ReviewPage() {
  const current = await requirePage();
  const canTb = can(current.role, "tb.review");
  const canJr = can(current.role, "journal.review");
  const canAi = can(current.role, "ai.review");

  if (!canTb && !canJr && !canAi) {
    return (
      <>
        <PageHeader
          eyebrow="Close"
          title="Review & approve"
          description="Approve submitted trial balances, journals, and AI notes."
        />
        <Card className="items-center gap-3 py-16 text-center">
          <Inbox className="size-8 text-muted-foreground" />
          <p className="font-medium">No review access</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Your role cannot approve submissions. Ask an admin to assign Reviewer, Controller, or Admin.
          </p>
        </Card>
      </>
    );
  }

  const submitter = alias(user, "submitter");
  const creator = alias(user, "creator");

  const [pendingTbs, pendingJournals, pendingNotes] = await Promise.all([
    canTb
      ? db
          .select({
            id: trialBalances.id,
            status: trialBalances.status,
            submittedAt: trialBalances.submittedAt,
            entityCode: entities.code,
            entityName: entities.name,
            periodId: periods.id,
            year: periods.year,
            month: periods.month,
            specialPeriod: periods.specialPeriod,
            submitterName: submitter.name,
            submitterId: trialBalances.submittedBy,
            uploadedBy: trialBalances.uploadedBy,
            periodStatus: periods.status,
          })
          .from(trialBalances)
          .innerJoin(entities, eq(entities.id, trialBalances.entityId))
          .innerJoin(periods, eq(periods.id, trialBalances.periodId))
          .leftJoin(submitter, eq(submitter.id, trialBalances.submittedBy))
          .where(and(eq(entities.orgId, current.orgId), eq(trialBalances.status, "submitted")))
          .orderBy(desc(trialBalances.submittedAt))
      : Promise.resolve([]),
    canJr
      ? db
          .select({
            id: journals.id,
            number: journals.number,
            description: journals.description,
            submittedAt: journals.submittedAt,
            createdBy: journals.createdBy,
            creatorName: creator.name,
            year: periods.year,
            month: periods.month,
            specialPeriod: periods.specialPeriod,
            periodStatus: periods.status,
          })
          .from(journals)
          .innerJoin(periods, eq(periods.id, journals.periodId))
          .leftJoin(creator, eq(creator.id, journals.createdBy))
          .where(and(eq(journals.orgId, current.orgId), eq(journals.status, "submitted")))
          .orderBy(desc(journals.submittedAt))
      : Promise.resolve([]),
    canAi
      ? db
          .select({
            id: aiNotes.id,
            content: aiNotes.content,
            createdBy: aiNotes.createdBy,
            createdAt: aiNotes.createdAt,
            creatorName: creator.name,
            accountCode: groupAccounts.code,
            accountName: groupAccounts.name,
            year: periods.year,
            month: periods.month,
            specialPeriod: periods.specialPeriod,
            periodStatus: periods.status,
          })
          .from(aiNotes)
          .innerJoin(periods, eq(periods.id, aiNotes.periodId))
          .leftJoin(creator, eq(creator.id, aiNotes.createdBy))
          .leftJoin(groupAccounts, eq(groupAccounts.id, aiNotes.groupAccountId))
          .where(and(eq(aiNotes.orgId, current.orgId), eq(aiNotes.status, "submitted")))
          .orderBy(desc(aiNotes.createdAt))
      : Promise.resolve([]),
  ]);

  type QueueItem = {
    key: string;
    kind: "tb" | "journal" | "ai_note";
    kindLabel: string;
    title: string;
    detail: string;
    submitter: string;
    when: Date | null;
    href: string;
    id: string;
    canAct: boolean;
    blockedReason?: string;
  };

  const items: QueueItem[] = [];

  for (const tb of pendingTbs) {
    const own = tb.submitterId === current.id || tb.uploadedBy === current.id;
    const sodOk = canBypassSoD(current.role) || !own;
    const periodOpen = tb.periodStatus === "open";
    items.push({
      key: `tb-${tb.id}`,
      kind: "tb",
      kindLabel: "Trial balance",
      title: `${tb.entityCode} · ${tb.entityName}`,
      detail: periodLabel({ year: tb.year, month: tb.month, specialPeriod: tb.specialPeriod }),
      submitter: tb.submitterName ?? "—",
      when: tb.submittedAt,
      href: `/trial-balances/${tb.id}`,
      id: tb.id,
      canAct: sodOk && periodOpen,
      blockedReason: !periodOpen ? "Period locked" : !sodOk ? "You prepared this" : undefined,
    });
  }

  for (const j of pendingJournals) {
    const own = j.createdBy === current.id;
    const sodOk = canBypassSoD(current.role) || !own;
    const periodOpen = j.periodStatus === "open";
    items.push({
      key: `jr-${j.id}`,
      kind: "journal",
      kindLabel: "Group journal",
      title: `JE-${j.number} · ${j.description}`,
      detail: periodLabel({ year: j.year, month: j.month, specialPeriod: j.specialPeriod }),
      submitter: j.creatorName ?? "—",
      when: j.submittedAt,
      href: `/journals/${j.id}`,
      id: j.id,
      canAct: sodOk && periodOpen,
      blockedReason: !periodOpen ? "Period locked" : !sodOk ? "You created this" : undefined,
    });
  }

  for (const n of pendingNotes) {
    const own = n.createdBy === current.id;
    const sodOk = canBypassSoD(current.role) || !own;
    const periodOpen = n.periodStatus === "open";
    const account = n.accountCode ? `${n.accountCode} · ${n.accountName}` : "Overall commentary";
    items.push({
      key: `ai-${n.id}`,
      kind: "ai_note",
      kindLabel: "AI note",
      title: account,
      detail: `${periodLabel({ year: n.year, month: n.month, specialPeriod: n.specialPeriod })} · ${n.content.slice(0, 80)}${n.content.length > 80 ? "…" : ""}`,
      submitter: n.creatorName ?? "—",
      when: n.createdAt,
      href: "/ai-notes",
      id: n.id,
      canAct: sodOk && periodOpen,
      blockedReason: !periodOpen ? "Period locked" : !sodOk ? "You generated this" : undefined,
    });
  }

  items.sort((a, b) => (b.when?.getTime() ?? 0) - (a.when?.getTime() ?? 0));
  const actionable = items.filter((i) => i.canAct).length;

  return (
    <>
      <PageHeader
        eyebrow="Close"
        title="Review & approve"
        description="Queue of submitted trial balances, group journals, and AI variance notes waiting for sign-off."
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Summary label="Awaiting review" value={String(items.length)} />
        <Summary label="You can act on" value={String(actionable)} />
        <Summary
          label="Your review rights"
          value={[canTb && "TBs", canJr && "Journals", canAi && "AI notes"].filter(Boolean).join(" · ") || "—"}
        />
      </div>

      {items.length === 0 ? (
        <Card className="items-center gap-3 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
            <ClipboardCheck className="size-6" />
          </div>
          <p className="font-medium">Inbox clear</p>
          <p className="max-w-md text-sm text-muted-foreground">Nothing is waiting for approval right now.</p>
        </Card>
      ) : (
        <Card className="gap-0 overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="ps-4">Type</TableHead>
                <TableHead>Item</TableHead>
                <TableHead>Submitted by</TableHead>
                <TableHead>When</TableHead>
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.key}>
                  <TableCell className="ps-4">
                    <Badge variant="secondary">{item.kindLabel}</Badge>
                  </TableCell>
                  <TableCell>
                    <p className="font-medium">{item.title}</p>
                    <p className="text-xs text-muted-foreground">{item.detail}</p>
                    {item.blockedReason && (
                      <p className="mt-1 text-xs text-amber-700">{item.blockedReason}</p>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">{item.submitter}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {item.when ? formatDateTime(item.when) : "—"}
                  </TableCell>
                  <TableCell>
                    <ReviewItemActions kind={item.kind} id={item.id} href={item.href} canAct={item.canAct} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <Card size="sm" className="px-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    </Card>
  );
}
