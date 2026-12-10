import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { BarChart } from "@/components/dashboard-charts";
import { WaterfallChart } from "@/components/waterfall-chart";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatAmount, formatPct, periodLabel } from "@/lib/format";
import { getGroupCloseSummary, type CloseStepStatus } from "@/lib/group-close";
import { resolvePeriod } from "@/lib/periods";
import { requirePage } from "@/lib/session";

const STEP_STYLES: Record<CloseStepStatus, string> = {
  done: "border-primary/25 bg-primary/5 hover:border-primary/40",
  active: "border-amber-400/50 bg-amber-50 hover:border-amber-500/60 dark:bg-amber-950/30",
  todo: "border-border bg-card hover:border-muted-foreground/30",
};

export default async function GroupClosePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const params = await searchParams;
  const { periods, selected } = await resolvePeriod(current.orgId, params.period);
  const ccy = current.presentationCurrency;

  if (!selected) {
    return (
      <>
        <PageHeader
          eyebrow="Close"
          title="Group close"
          description="Month-by-month cockpit for collection through reporting."
        />
        <NoPeriod />
      </>
    );
  }

  const summary = await getGroupCloseSummary(
    current.orgId,
    selected.id,
    ccy,
    selected.status === "locked",
  );

  const entityCount = summary.entities.length;
  const currencyList = summary.currencies.join(", ");

  return (
    <>
      <PageHeader
        eyebrow="Close"
        title={`Group close · ${periodLabel(selected)}`}
        description={`${entityCount} entit${entityCount === 1 ? "y" : "ies"}, ${summary.currencies.length} currenc${summary.currencies.length === 1 ? "y" : "ies"}, presented in ${ccy}. Click any step to open it.`}
        actions={
          <PeriodPicker
            periods={periods.map((p) => ({
              id: p.id,
              label: periodLabel(p),
              locked: p.status === "locked",
            }))}
            selectedId={selected.id}
          />
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Consolidated revenue"
          value={formatAmount(summary.kpis.revenue)}
          hint={`${ccy} · external after eliminations`}
        />
        <Kpi
          label="Net profit (owners)"
          value={formatAmount(summary.kpis.netProfit)}
          hint="After NCI and adjustments"
        />
        <Kpi label="Total assets" value={formatAmount(summary.kpis.totalAssets)} hint={`${ccy}`} />
        <Kpi
          label="Non-controlling interest"
          value={formatAmount(summary.kpis.nci)}
          hint={summary.kpis.nci.isZero() ? "No NCI balances" : "Equity + profit share"}
        />
      </div>

      <section className="mt-8">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Close progress</h2>
            <p className="text-sm text-muted-foreground">Eight steps from trial balances to locked reports</p>
          </div>
          <Badge variant="secondary">{selected.status === "locked" ? "Period locked" : "Period open"}</Badge>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {summary.steps.map((step) => (
            <Link
              key={step.n}
              href={`${step.href}?period=${selected.id}`}
              className={cn(
                "group rounded-xl border p-4 transition-colors",
                STEP_STYLES[step.status],
              )}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Step {step.n}
                </span>
                <ArrowRight className="size-3.5 text-muted-foreground opacity-0 transition group-hover:opacity-100" />
              </div>
              <p className="font-semibold tracking-tight">{step.label}</p>
              <p className="mt-1 text-sm text-muted-foreground">{step.detail}</p>
            </Link>
          ))}
        </div>
      </section>

      <Card className="mt-8">
        <CardHeader>
          <CardTitle className="text-lg">
            Profit bridge: from company profits to group profit ({ccy})
          </CardTitle>
          <CardDescription>
            Entity profits, then intercompany eliminations, NCI, and adjustments. Group is owners&apos; profit.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <WaterfallChart bars={summary.profitBridge} unit={ccy} />
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Revenue by entity</CardTitle>
            <CardDescription>Translated company revenue · {ccy}</CardDescription>
          </CardHeader>
          <CardContent>
            <BarChart
              slices={summary.revenueByEntity.map((r) => ({
                label: r.code,
                value: r.value,
                hint: formatAmount(r.value),
              }))}
              unit={ccy}
              emptyMessage={
                summary.hasRun ? "No revenue lines in this run" : "Run consolidation to see entity revenue"
              }
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Entities</CardTitle>
            <CardDescription>
              {currencyList ? `Currencies: ${currencyList}` : "Active group structure"}
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Entity</TableHead>
                  <TableHead>Currency</TableHead>
                  <TableHead className="text-right">Ownership</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.entities.map((e) => (
                  <TableRow key={e.code}>
                    <TableCell>
                      <div style={{ paddingLeft: `${e.depth * 12}px` }}>
                        <p className="font-medium">{e.name}</p>
                        <p className="text-xs text-muted-foreground">{e.code}</p>
                      </div>
                    </TableCell>
                    <TableCell className="tabular-nums">{e.currency}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatPct(e.ownershipPct, 0)}
                      {e.depth > 0 && Number(e.effectivePct) !== Number(e.ownershipPct) && (
                        <span className="ml-1 text-xs text-muted-foreground">
                          ({formatPct(e.effectivePct, 1)} eff.)
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {!summary.entities.length && (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center text-muted-foreground">
                      No entities yet —{" "}
                      <Link href="/entities" className="text-primary hover:underline">
                        set up group structure
                      </Link>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl font-semibold tracking-tight tabular-nums">{value}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}
