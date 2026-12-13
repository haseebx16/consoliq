import Link from "next/link";
import Decimal from "decimal.js";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { ArrowRight, Building2, CalendarRange, Coins, Users, type LucideIcon } from "lucide-react";
import { BarChart, ColumnChart, DonutChart } from "@/components/dashboard-charts";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/db";
import {
  auditLog,
  consolidationLines,
  consolidationRuns,
  entities,
  groupAccounts,
  memberships,
  periods,
  trialBalances,
} from "@/db/schema";
import { describeAudit } from "@/lib/audit-labels";
import { formatAmount, formatDateTime, formatPct, periodLabel } from "@/lib/format";
import { buildGroupTree, flattenTree } from "@/lib/group";
import { can } from "@/lib/permissions";
import { getOnboardingState } from "@/lib/onboarding";
import { getLatestReport } from "@/lib/reports";
import { getT } from "@/i18n/get-locale";
import { requirePage } from "@/lib/session";
import { Onboarding } from "./onboarding";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage();
  const { t } = await getT();
  const { denied } = await searchParams;
  const orgId = current.orgId;
  const ccy = current.presentationCurrency;

  const [entityRows, [userCount], periodRows, activity, onboarding] = await Promise.all([
    db.select().from(entities).where(and(eq(entities.orgId, orgId), eq(entities.active, true))),
    db.select({ n: count() }).from(memberships).where(and(eq(memberships.orgId, orgId), eq(memberships.active, true))),
    db.select().from(periods).where(eq(periods.orgId, orgId)).orderBy(desc(periods.year), desc(periods.month)),
    db.select().from(auditLog).where(eq(auditLog.orgId, orgId)).orderBy(desc(auditLog.id)).limit(8),
    getOnboardingState(orgId, ccy),
  ]);

  const period = periodRows.find((p) => p.status === "open") ?? periodRows[0] ?? null;
  const tree = flattenTree(buildGroupTree(entityRows));
  const currencies = [...new Set(entityRows.map((e) => e.functionalCurrency))];

  const showCloseKpis = Boolean(period && can(current.role, "reports.view"));

  const [tbStatusRows, report, entityContribution, nciTags] = await Promise.all([
    period
      ? db
          .select({
            status: trialBalances.status,
            n: count(),
          })
          .from(trialBalances)
          .innerJoin(entities, eq(entities.id, trialBalances.entityId))
          .where(and(eq(trialBalances.periodId, period.id), eq(entities.orgId, orgId)))
          .groupBy(trialBalances.status)
      : Promise.resolve([] as { status: string; n: number }[]),
    period ? getLatestReport(orgId, period.id, ccy) : Promise.resolve(null),
    period ? entityContributionBars(orgId, period.id) : Promise.resolve([] as { label: string; value: number }[]),
    showCloseKpis
      ? db
          .select({ id: groupAccounts.id, systemTag: groupAccounts.systemTag })
          .from(groupAccounts)
          .where(eq(groupAccounts.orgId, orgId))
      : Promise.resolve([] as { id: string; systemTag: string | null }[]),
  ]);

  const nciIds = new Set(
    nciTags.filter((t) => t.systemTag === "nci_equity" || t.systemTag === "nci_profit").map((t) => t.id),
  );
  let kpiRevenue = new Decimal(0);
  let kpiExpense = new Decimal(0);
  let kpiAssets = new Decimal(0);
  let kpiNci = new Decimal(0);
  if (report) {
    for (const a of report.accounts) {
      if (a.type === "revenue") kpiRevenue = kpiRevenue.plus(a.amount.neg());
      if (a.type === "expense") kpiExpense = kpiExpense.plus(a.amount);
      if (a.type === "asset") kpiAssets = kpiAssets.plus(a.amount.abs());
      if (nciIds.has(a.accountId)) kpiNci = kpiNci.plus(a.amount.abs());
    }
  }
  const kpiProfit = kpiRevenue.minus(kpiExpense);
  const closeKpis = showCloseKpis && report;

  const ownershipSlices = tree.map((e) => ({
    label: e.code,
    value: Number(e.effectivePct.toFixed(2)),
    hint: formatPct(e.effectivePct, 1),
  }));

  const tbStatusLabels: Record<string, string> = {
    draft: t("status.draft"),
    submitted: t("status.submitted"),
    approved: t("status.approved"),
    rejected: t("status.rejected"),
  };
  const tbSlices = tbStatusRows.map((r) => ({
    label: tbStatusLabels[r.status] ?? r.status,
    value: r.n,
  }));
  const tbTotal = tbSlices.reduce((s, x) => s + x.value, 0);

  const typeTotals = new Map<string, Decimal>();
  if (report) {
    for (const a of report.accounts) {
      typeTotals.set(a.type, (typeTotals.get(a.type) ?? new Decimal(0)).plus(a.amount.abs()));
    }
  }
  const typeOrder = ["asset", "liability", "equity", "revenue", "expense"] as const;
  const typeLabels: Record<(typeof typeOrder)[number], string> = {
    asset: t("types.asset"),
    liability: t("types.liability"),
    equity: t("types.equity"),
    revenue: t("types.revenue"),
    expense: t("types.expense"),
  };
  const statementSlices = typeOrder
    .map((t) => ({
      label: typeLabels[t],
      value: typeTotals.get(t)?.toNumber() ?? 0,
    }))
    .filter((s) => s.value > 0);

  if (onboarding.mode === "full") {
    return (
      <>
        <div className="mb-8">
          <p className="mb-1.5 text-xs font-semibold tracking-wider text-primary uppercase">{current.orgName}</p>
          <h1 className="text-3xl font-semibold tracking-tight">{t("dashboard.hello", { name: current.name.split(" ")[0] ?? "" })}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("dashboard.signedInAs")} <span className="font-medium text-foreground">{t(`roles.${current.role}`)}</span>.
          </p>
        </div>
        {denied && (
          <div className="mb-6 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            {t("dashboard.denied")}
          </div>
        )}
        <Onboarding state={onboarding} />
      </>
    );
  }

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1.5 text-xs font-semibold tracking-wider text-primary uppercase">{current.orgName}</p>
          <h1 className="text-3xl font-semibold tracking-tight">{t("dashboard.hello", { name: current.name.split(" ")[0] ?? "" })}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("dashboard.signedInAs")} <span className="font-medium text-foreground">{t(`roles.${current.role}`)}</span>.{" "}
            {t(`roleDesc.${current.role}`)}
          </p>
        </div>
        {period && (
          <Badge variant="secondary" className="h-8 px-3 text-sm">
            {periodLabel(period)} · {period.status === "locked" ? t("common.locked") : t("common.open")}
          </Badge>
        )}
      </div>

      {denied && (
        <div className="mb-6 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          {t("dashboard.denied")}
        </div>
      )}

      <Onboarding state={onboarding} />

      {closeKpis && period && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {(
            [
              {
                label: t("dash.revenue"),
                value: formatAmount(kpiRevenue),
                hint: t("dash.revenueHint", { ccy }),
              },
              {
                label: t("dash.profit"),
                value: formatAmount(kpiProfit),
                hint: t("dash.profitHint"),
              },
              {
                label: t("dash.assets"),
                value: formatAmount(kpiAssets),
                hint: ccy,
              },
              {
                label: t("dash.nci"),
                value: formatAmount(kpiNci),
                hint: kpiNci.isZero() ? t("dash.nciNone") : t("dash.nciHint"),
              },
            ] as const
          ).map((kpi) => (
            <Card key={kpi.label}>
              <CardHeader className="pb-2">
                <CardDescription>{kpi.label}</CardDescription>
                <CardTitle className="text-2xl font-semibold tracking-tight tabular-nums">{kpi.value}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground">{kpi.hint}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={Building2} label={t("dash.entities")} value={entityRows.length} hint={t("dash.subsidiaries", { n: tree.filter((e) => e.depth > 0).length })} />
        <Stat icon={Coins} label={t("dash.currencies")} value={currencies.length} hint={currencies.join(" · ") || t("common.noneYet")} />
        <Stat icon={Users} label={t("dash.team")} value={userCount.n} hint={t("dash.teamHint")} />
        <Stat
          icon={CalendarRange}
          label={t("dash.period")}
          value={period ? periodLabel(period) : "—"}
          hint={period ? (period.status === "locked" ? t("common.locked") : t("common.open")) : t("dash.noPeriod")}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t("dash.tbStatus")}</CardTitle>
            <CardDescription>
              {period ? t("dash.tbDesc", { period: periodLabel(period) }) : t("dash.tbDescEmpty")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DonutChart
              slices={tbSlices}
              centerValue={String(tbTotal)}
              centerLabel={tbTotal === 1 ? "TB" : "TBs"}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t("dash.ownership")}</CardTitle>
            <CardDescription>{t("dash.ownershipDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <BarChart slices={ownershipSlices} unit="%" emptyMessage={t("dash.ownershipEmpty")} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle className="text-lg">{t("dash.mix")}</CardTitle>
              <CardDescription>
                {report ? t("dash.mixDesc", { ccy }) : t("dash.mixEmpty")}
              </CardDescription>
            </div>
            <Link href="/reports" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              {t("common.reports")} <ArrowRight className="size-3.5" />
            </Link>
          </CardHeader>
          <CardContent>
            <ColumnChart slices={statementSlices} unit={ccy} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle className="text-lg">{t("dash.contribution")}</CardTitle>
              <CardDescription>
                {period ? t("dash.contributionDesc", { period: periodLabel(period) }) : t("dash.contributionEmpty")}
              </CardDescription>
            </div>
            <Link
              href="/consolidation"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              {t("dash.consolidate")} <ArrowRight className="size-3.5" />
            </Link>
          </CardHeader>
          <CardContent>
            <BarChart
              slices={entityContribution}
              unit={ccy}
              emptyMessage={t("dash.contributionNone")}
            />
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-lg">{t("dash.structure")}</CardTitle>
              <CardDescription>{t("dash.structureDesc")}</CardDescription>
            </div>
            <Link href="/entities" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              {t("common.manage")} <ArrowRight className="size-3.5" />
            </Link>
          </CardHeader>
          <CardContent>
            {tree.length === 0 ? (
              <EmptyHint icon={Building2} text={t("dash.noEntities")} href="/entities" cta={t("dash.addParent")} />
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
                        <span className="text-muted-foreground">{t("common.group")}</span>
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
              <CardTitle className="text-lg">{t("dash.activity")}</CardTitle>
              <CardDescription>{t("dash.activityDesc")}</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {activity.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">{t("dash.noActivity")}</p>
            ) : (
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
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

async function entityContributionBars(orgId: string, periodId: string) {
  const [run] = await db
    .select()
    .from(consolidationRuns)
    .where(and(eq(consolidationRuns.orgId, orgId), eq(consolidationRuns.periodId, periodId)))
    .orderBy(desc(consolidationRuns.createdAt))
    .limit(1);
  if (!run) return [];

  const rows = await db
    .select({
      code: entities.code,
      name: entities.name,
      total: sql<string>`coalesce(sum(abs(${consolidationLines.amount})), 0)`,
    })
    .from(consolidationLines)
    .innerJoin(entities, eq(entities.id, consolidationLines.entityId))
    .where(
      and(
        eq(consolidationLines.runId, run.id),
        eq(consolidationLines.stage, "translated"),
        eq(entities.orgId, orgId),
      ),
    )
    .groupBy(entities.code, entities.name)
    .orderBy(desc(sql`sum(abs(${consolidationLines.amount}))`));

  return rows
    .map((r) => ({
      label: r.code,
      value: new Decimal(r.total).toNumber(),
      hint: undefined as string | undefined,
    }))
    .filter((r) => r.value > 0);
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
