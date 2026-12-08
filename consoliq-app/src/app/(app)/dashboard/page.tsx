import Link from "next/link";
import { and, count, desc, eq, sql } from "drizzle-orm";
import {
  ArrowLeftRight,
  ArrowRight,
  Building2,
  CalendarRange,
  Coins,
  FileCheck2,
  Landmark,
  Layers,
  Lock,
  Network,
  ShieldCheck,
  Upload,
  Users,
  type LucideIcon,
} from "lucide-react";
import { db } from "@/db";
import {
  auditLog,
  consolidationRuns,
  entities,
  entityAccounts,
  fxRates,
  journals,
  memberships,
  periods,
  trialBalances,
} from "@/db/schema";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { describeAudit } from "@/lib/audit-labels";
import { buildGroupTree, flattenTree } from "@/lib/group";
import { formatDateTime, formatPct, periodLabel } from "@/lib/format";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/lib/permissions";
import { requirePage } from "@/lib/session";

type StepStatus = "done" | "active" | "todo";
type Step = { icon: LucideIcon; label: string; detail: string; status: StepStatus };

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage();
  const { denied } = await searchParams;
  const orgId = current.orgId;

  const [entityRows, [userCount], periodRows, activity] = await Promise.all([
    db.select().from(entities).where(and(eq(entities.orgId, orgId), eq(entities.active, true))),
    db.select({ n: count() }).from(memberships).where(and(eq(memberships.orgId, orgId), eq(memberships.active, true))),
    db.select().from(periods).where(eq(periods.orgId, orgId)).orderBy(desc(periods.year), desc(periods.month)),
    db.select().from(auditLog).where(eq(auditLog.orgId, orgId)).orderBy(desc(auditLog.id)).limit(8),
  ]);

  const period = periodRows.find((p) => p.status === "open") ?? periodRows[0] ?? null;
  const tree = flattenTree(buildGroupTree(entityRows));
  const currencies = [...new Set(entityRows.map((e) => e.functionalCurrency))];
  const foreignCurrencies = currencies.filter((c) => c !== current.presentationCurrency);

  const steps = period
    ? await closeSteps(orgId, period.id, period.status === "locked", entityRows.length, foreignCurrencies)
    : null;
  const doneCount = steps?.filter((s) => s.status === "done").length ?? 0;

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1.5 text-xs font-semibold tracking-wider text-primary uppercase">{current.orgName}</p>
          <h1 className="text-3xl font-semibold tracking-tight">Good to see you, {current.name.split(" ")[0]}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Signed in as <span className="font-medium text-foreground">{ROLE_LABELS[current.role]}</span>.{" "}
            {ROLE_DESCRIPTIONS[current.role]}
          </p>
        </div>
      </div>

      {denied && (
        <div className="mb-6 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          Your role does not have access to that page.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={Building2} label="Active entities" value={entityRows.length} hint={`${tree.filter((e) => e.depth > 0).length} subsidiaries`} />
        <Stat icon={Coins} label="Currencies" value={currencies.length} hint={currencies.join(" · ") || "None yet"} />
        <Stat icon={Users} label="Team members" value={userCount.n} hint="With role-based access" />
        <Stat
          icon={CalendarRange}
          label="Current period"
          value={period ? periodLabel(period) : "—"}
          hint={period ? (period.status === "locked" ? "Locked" : "Open") : "No period yet"}
        />
      </div>

      <Card className="mt-6 overflow-hidden pb-0">
        <CardHeader className="border-b">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg">Group close</CardTitle>
              <CardDescription>
                {period ? `${periodLabel(period)} · ${doneCount} of 8 steps complete` : "Open a reporting period to start the close."}
              </CardDescription>
            </div>
            {period && (
              <div className="flex items-center gap-3">
                <div className="h-2 w-40 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(doneCount / 8) * 100}%` }} />
                </div>
                <span className="text-sm font-medium tabular-nums">{Math.round((doneCount / 8) * 100)}%</span>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {steps ? (
            <ol className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((s, i) => (
                <li key={s.label} className="bg-card p-5">
                  <div className="flex items-center justify-between">
                    <div
                      className={`flex size-9 items-center justify-center rounded-lg ${
                        s.status === "done"
                          ? "bg-primary text-primary-foreground"
                          : s.status === "active"
                            ? "bg-secondary text-secondary-foreground ring-1 ring-primary/30"
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      <s.icon className="size-4" />
                    </div>
                    <span className="text-xs font-medium text-muted-foreground tabular-nums">Step {i + 1}</span>
                  </div>
                  <p className="mt-4 font-medium">{s.label}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{s.detail}</p>
                  <StepBadge status={s.status} />
                </li>
              ))}
            </ol>
          ) : (
            <div className="flex flex-col items-center gap-3 p-10 text-center">
              <CalendarRange className="size-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">No reporting period yet.</p>
              <Link href="/periods" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                Go to periods <ArrowRight className="size-3.5" />
              </Link>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-lg">Group structure</CardTitle>
              <CardDescription>Effective ownership through the chain</CardDescription>
            </div>
            <Link href="/entities" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              Manage <ArrowRight className="size-3.5" />
            </Link>
          </CardHeader>
          <CardContent>
            {tree.length === 0 ? (
              <EmptyHint icon={Building2} text="No entities yet." href="/entities" cta="Add the group parent" />
            ) : (
              <ul className="space-y-1">
                {tree.slice(0, 8).map((e) => (
                  <li
                    key={e.id}
                    className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted/60"
                    style={{ paddingInlineStart: `${0.5 + e.depth * 1.25}rem` }}
                  >
                    <div
                      className={`flex size-8 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold ${
                        e.depth === 0 ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"
                      }`}
                    >
                      {e.code.slice(0, 3)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{e.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {e.country} · {e.functionalCurrency}
                      </p>
                    </div>
                    <div className="w-28">
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Group</span>
                        <span className="font-medium tabular-nums">{formatPct(e.effectivePct, 1)}</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${e.effectivePct.toNumber()}%` }} />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-lg">Recent activity</CardTitle>
              <CardDescription>From the tamper-evident audit log</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <ol className="relative space-y-4 border-s ps-5">
              {activity.map((a) => (
                <li key={a.id} className="relative">
                  <span className="absolute top-1.5 -start-[1.6rem] size-2.5 rounded-full border-2 border-background bg-primary" />
                  <p className="text-sm">
                    <span className="font-medium">{a.userEmail?.split("@")[0]}</span>{" "}
                    <span className="text-muted-foreground">{describeAudit(a.action, a.details ?? null)}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(a.createdAt)}</p>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

async function closeSteps(
  orgId: string,
  periodId: string,
  locked: boolean,
  entityCount: number,
  foreignCurrencies: string[],
): Promise<Step[]> {
  const [[tb], [mapping], fx, [run], [jr]] = await Promise.all([
    db
      .select({
        uploaded: count(),
        approved: sql<number>`count(*) filter (where ${trialBalances.status} = 'approved')`.mapWith(Number),
      })
      .from(trialBalances)
      .innerJoin(entities, eq(entities.id, trialBalances.entityId))
      .where(and(eq(trialBalances.periodId, periodId), eq(entities.orgId, orgId))),
    db
      .select({ total: count(), mapped: count(entityAccounts.groupAccountId) })
      .from(entityAccounts)
      .innerJoin(entities, eq(entities.id, entityAccounts.entityId))
      .where(eq(entities.orgId, orgId)),
    db.select({ currency: fxRates.currency }).from(fxRates).where(eq(fxRates.periodId, periodId)),
    db.select({ n: count() }).from(consolidationRuns).where(eq(consolidationRuns.periodId, periodId)),
    db
      .select({
        total: count(),
        pending: sql<number>`count(*) filter (where ${journals.status} in ('draft','submitted'))`.mapWith(Number),
      })
      .from(journals)
      .where(and(eq(journals.periodId, periodId), eq(journals.orgId, orgId))),
  ]);

  const status = (done: boolean, started: boolean): StepStatus => (done ? "done" : started ? "active" : "todo");
  const fxHave = new Set(fx.map((f) => f.currency));
  const fxMissing = foreignCurrencies.filter((c) => !fxHave.has(c));
  const hasRun = run.n > 0;

  return [
    {
      icon: Upload,
      label: "Collect",
      detail: `${tb.uploaded} of ${entityCount} trial balances uploaded`,
      status: status(entityCount > 0 && tb.uploaded >= entityCount, tb.uploaded > 0),
    },
    {
      icon: Layers,
      label: "Map & validate",
      detail: mapping.total ? `${mapping.mapped} of ${mapping.total} accounts mapped` : "No accounts imported yet",
      status: status(mapping.total > 0 && mapping.mapped === mapping.total, mapping.mapped > 0),
    },
    {
      icon: Landmark,
      label: "Translate",
      detail: foreignCurrencies.length
        ? fxMissing.length
          ? `Rates missing: ${fxMissing.join(", ")}`
          : "All rates entered"
        : "All entities report in SAR",
      status: status(fxMissing.length === 0 && (foreignCurrencies.length === 0 ? tb.uploaded > 0 : true), fxHave.size > 0),
    },
    {
      icon: ArrowLeftRight,
      label: "Intercompany",
      detail: hasRun ? "Matched in latest run" : "Runs with consolidation",
      status: status(hasRun, false),
    },
    {
      icon: Network,
      label: "Eliminate",
      detail: hasRun ? `${run.n} consolidation run${run.n === 1 ? "" : "s"}` : "Not run yet",
      status: status(hasRun, false),
    },
    {
      icon: FileCheck2,
      label: "Adjust",
      detail: jr.total ? `${jr.pending} of ${jr.total} journals pending` : "No group journals",
      status: status(hasRun && jr.pending === 0, jr.total > 0),
    },
    {
      icon: ShieldCheck,
      label: "Approve",
      detail: `${tb.approved} of ${tb.uploaded} trial balances approved`,
      status: status(tb.uploaded > 0 && tb.approved === tb.uploaded && tb.uploaded >= entityCount, tb.approved > 0),
    },
    {
      icon: Lock,
      label: "Report & lock",
      detail: locked ? "Period locked" : "Period open",
      status: status(locked, hasRun),
    },
  ];
}

function Stat({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: number | string; hint: string }) {
  return (
    <Card className="relative overflow-hidden">
      <CardContent className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-2 truncate text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
          <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p>
        </div>
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
          <Icon className="size-5" />
        </div>
      </CardContent>
    </Card>
  );
}

function StepBadge({ status }: { status: StepStatus }) {
  if (status === "done") return <Badge className="mt-3">Complete</Badge>;
  if (status === "active") return <Badge variant="secondary" className="mt-3">In progress</Badge>;
  return <Badge variant="outline" className="mt-3 text-muted-foreground">Not started</Badge>;
}

function EmptyHint({ icon: Icon, text, href, cta }: { icon: LucideIcon; text: string; href: string; cta: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <Icon className="size-8 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{text}</p>
      <Link href={href} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
        {cta} <ArrowRight className="size-3.5" />
      </Link>
    </div>
  );
}
