import Link from "next/link";
import { and, desc, eq, gte, inArray, like, lte } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ClipboardCheck, Inbox } from "lucide-react";
import { db } from "@/db";
import { auditLog, entities, journals, periods, trialBalances, user } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { describeAudit, formatAuditDetails } from "@/lib/audit-labels";
import { formatDateTime, periodLabel } from "@/lib/format";
import { can, canBypassSoD } from "@/lib/permissions";
import { getT } from "@/i18n/get-locale";
import { requirePage } from "@/lib/session";
import { ReviewItemActions } from "./review-actions";

const HISTORY_ACTIONS = ["tb.approved", "tb.rejected", "journal.approved", "journal.rejected"] as const;

export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage();
  const { t } = await getT();
  const params = await searchParams;
  const canTb = can(current.role, "tb.review");
  const canJr = can(current.role, "journal.review");

  if (!canTb && !canJr) {
    return (
      <>
        <PageHeader
          eyebrow={t("pages.closeEyebrow")}
          title={t("pages.reviewTitle")}
          description={t("pages.reviewDesc")}
        />
        <Card className="items-center gap-3 py-16 text-center">
          <Inbox className="size-8 text-muted-foreground" />
          <p className="font-medium">{t("reviewUi.noAccess")}</p>
          <p className="max-w-md text-sm text-muted-foreground">{t("reviewUi.noAccessBody")}</p>
        </Card>
      </>
    );
  }

  const submitter = alias(user, "submitter");
  const creator = alias(user, "creator");

  const [pendingTbs, pendingJournals] = await Promise.all([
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
  ]);

  type QueueItem = {
    key: string;
    kind: "tb" | "journal";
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

  items.sort((a, b) => (b.when?.getTime() ?? 0) - (a.when?.getTime() ?? 0));
  const actionable = items.filter((i) => i.canAct).length;

  const kindFilter = typeof params.kind === "string" ? params.kind : "";
  const decisionFilter = typeof params.decision === "string" ? params.decision : "";
  const from = typeof params.from === "string" ? params.from : "";
  const to = typeof params.to === "string" ? params.to : "";
  const who = typeof params.who === "string" ? params.who : "";

  const historyFilters = [
    eq(auditLog.orgId, current.orgId),
    inArray(auditLog.action, [...HISTORY_ACTIONS]),
  ];
  if (kindFilter === "tb") historyFilters.push(like(auditLog.action, "tb.%"));
  if (kindFilter === "journal") historyFilters.push(like(auditLog.action, "journal.%"));
  if (decisionFilter === "approved") historyFilters.push(like(auditLog.action, "%.approved"));
  if (decisionFilter === "rejected") historyFilters.push(like(auditLog.action, "%.rejected"));
  if (from) historyFilters.push(gte(auditLog.createdAt, new Date(`${from}T00:00:00`)));
  if (to) historyFilters.push(lte(auditLog.createdAt, new Date(`${to}T23:59:59.999`)));
  if (who) historyFilters.push(eq(auditLog.userId, who));

  const history = await db
    .select()
    .from(auditLog)
    .where(and(...historyFilters))
    .orderBy(desc(auditLog.id))
    .limit(80);

  const recentReviewers = await db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .innerJoin(auditLog, eq(auditLog.userId, user.id))
    .where(and(eq(auditLog.orgId, current.orgId), inArray(auditLog.action, [...HISTORY_ACTIONS])))
    .limit(200);
  const reviewers = [...new Map(recentReviewers.map((r) => [r.id, r])).values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  return (
    <>
      <PageHeader
        eyebrow={t("pages.closeEyebrow")}
        title={t("pages.reviewTitle")}
        description={t("pages.reviewDesc")}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Summary label="Awaiting review" value={String(items.length)} />
        <Summary label="You can act on" value={String(actionable)} />
        <Summary
          label="Your review rights"
          value={[canTb && "TBs", canJr && "Journals"].filter(Boolean).join(" · ") || "—"}
        />
      </div>

      <section className="mb-10">
        <h2 className="mb-3 text-lg font-semibold tracking-tight">Inbox</h2>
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
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">History</h2>
            <p className="text-sm text-muted-foreground">What was approved or rejected, when, by whom, and why.</p>
          </div>
        </div>

        <Card className="mb-4 gap-0 p-4">
          <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Type</label>
              <NativeSelect name="kind" defaultValue={kindFilter}>
                <option value="">All types</option>
                <option value="tb">Trial balances</option>
                <option value="journal">Journals</option>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Decision</label>
              <NativeSelect name="decision" defaultValue={decisionFilter}>
                <option value="">All decisions</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Reviewer</label>
              <NativeSelect name="who" defaultValue={who}>
                <option value="">Anyone</option>
                {reviewers.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">From</label>
              <Input type="date" name="from" defaultValue={from} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">To</label>
              <Input type="date" name="to" defaultValue={to} />
            </div>
            <div className="flex gap-2 sm:col-span-2 lg:col-span-5">
              <Button type="submit" size="sm">
                Apply filters
              </Button>
              <Link href="/review" className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>
                Clear
              </Link>
            </div>
          </form>
        </Card>

        <Card className="gap-0 overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="ps-4">When</TableHead>
                <TableHead>Decision</TableHead>
                <TableHead>Item</TableHead>
                <TableHead>By</TableHead>
                <TableHead className="pe-4">Why / note</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                    No review history matches these filters.
                  </TableCell>
                </TableRow>
              ) : (
                history.map((row) => {
                  const details = (row.details ?? {}) as Record<string, unknown>;
                  const comment =
                    typeof details.comment === "string" && details.comment.trim()
                      ? details.comment
                      : "—";
                  const approved = row.action.endsWith(".approved");
                  const isTb = row.action.startsWith("tb.");
                  const reviewer =
                    reviewers.find((r) => r.id === row.userId)?.name ?? row.userEmail ?? "—";
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="ps-4 text-sm text-muted-foreground">
                        {formatDateTime(row.createdAt)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={approved ? "default" : "destructive"}>
                          {approved ? "Approved" : "Rejected"}
                        </Badge>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {isTb ? "Trial balance" : "Journal"}
                        </p>
                      </TableCell>
                      <TableCell className="text-sm">
                        <p className="font-medium">{describeAudit(row.action, details)}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatAuditDetails(row.action, details) || "—"}
                        </p>
                      </TableCell>
                      <TableCell className="text-sm">{reviewer}</TableCell>
                      <TableCell className="pe-4 text-sm text-muted-foreground">{comment}</TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </Card>
      </section>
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
