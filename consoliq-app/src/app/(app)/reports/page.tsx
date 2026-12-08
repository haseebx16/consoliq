import Link from "next/link";
import Decimal from "decimal.js";
import { Download, FileBarChart2, Layers } from "lucide-react";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatAmount, formatDateTime, periodLabel } from "@/lib/format";
import {
  getCashFlowStatement,
  getLatestReport,
  getReconciliationMatrix,
  type CashFlowLine,
  type ReconRow,
  type ReportAccount,
} from "@/lib/reports";
import { resolvePeriod } from "@/lib/periods";
import { requirePage } from "@/lib/session";

const BS_TYPES = ["asset", "liability", "equity"] as const;
const PL_TYPES = ["revenue", "expense"] as const;
const TYPE_LABELS = {
  asset: "Assets",
  liability: "Liabilities",
  equity: "Equity",
  revenue: "Revenue",
  expense: "Expenses",
};

type View = "bs" | "pl" | "recon" | "cf";

function parseView(v: string | string[] | undefined): View {
  if (v === "pl" || v === "recon" || v === "cf") return v;
  return "bs";
}

/** Statement presentation: assets as positive, liabilities/equity/revenue as credit-positive, expenses as positive costs. */
function displayAmount(r: ReportAccount) {
  if (r.type === "asset" || r.type === "expense") return r.amount;
  return r.amount.neg();
}

function displayRecon(type: ReportAccount["type"], amount: Decimal) {
  if (type === "asset" || type === "expense") return amount;
  return amount.neg();
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const params = await searchParams;
  const { periods, selected } = await resolvePeriod(current.orgId, params.period);
  const view = parseView(params.view);

  const header = (
    <PageHeader
      eyebrow="Close"
      title="Group reports"
      description="Reconcile company figures to the group total — intercompany, FX, and adjustments are separate columns. Click any figure to drill down."
      actions={
        selected && (
          <>
            <PeriodPicker
              periods={periods.map((p) => ({ id: p.id, label: periodLabel(p), locked: p.status === "locked" }))}
              selectedId={selected.id}
            />
            <a
              href={`/api/reports/export?period=${selected.id}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-2.5 text-sm font-medium hover:bg-muted"
            >
              <Download className="size-4" />
              Export Excel
            </a>
          </>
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

  const [report, matrix, cashFlow] = await Promise.all([
    getLatestReport(current.orgId, selected.id, current.presentationCurrency),
    view === "recon"
      ? getReconciliationMatrix(current.orgId, selected.id, current.presentationCurrency)
      : Promise.resolve(null),
    view === "cf"
      ? getCashFlowStatement(current.orgId, selected.id, current.presentationCurrency)
      : Promise.resolve(null),
  ]);

  const hasRun = Boolean(report);
  const runMeta = report?.run ?? matrix?.run ?? cashFlow?.run;

  return (
    <>
      {header}

      {!hasRun && view !== "recon" && view !== "cf" ? (
        <EmptyRun periodId={selected.id} label={periodLabel(selected)} />
      ) : !runMeta && (view === "recon" || view === "cf") ? (
        <EmptyRun periodId={selected.id} label={periodLabel(selected)} />
      ) : (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Tab href={`/reports?period=${selected.id}&view=bs`} active={view === "bs"} label="Financial position" />
              <Tab href={`/reports?period=${selected.id}&view=pl`} active={view === "pl"} label="Profit or loss" />
              <Tab href={`/reports?period=${selected.id}&view=recon`} active={view === "recon"} label="Reconciliation" />
              <Tab href={`/reports?period=${selected.id}&view=cf`} active={view === "cf"} label="Cash flow" />
            </div>
            {runMeta && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Layers className="size-4" />
                Latest run {formatDateTime(runMeta.createdAt)}
                {runMeta.preview ? <Badge variant="secondary">Preview</Badge> : <Badge>Final</Badge>}
              </div>
            )}
          </div>

          {view === "bs" && report && (
            <Statement
              title="Consolidated statement of financial position"
              currency={report.presentationCurrency}
              period={periodLabel(selected)}
              sections={BS_TYPES.map((type) => ({
                type,
                label: TYPE_LABELS[type],
                rows: report.accounts.filter((a) => a.type === type),
              }))}
              runId={report.run.id}
              footer={bsFooter(report.accounts)}
            />
          )}
          {view === "pl" && report && (
            <Statement
              title="Consolidated statement of profit or loss"
              currency={report.presentationCurrency}
              period={periodLabel(selected)}
              sections={PL_TYPES.map((type) => ({
                type,
                label: TYPE_LABELS[type],
                rows: report.accounts.filter((a) => a.type === type),
              }))}
              runId={report.run.id}
              footer={plFooter(report.accounts)}
            />
          )}
          {view === "recon" && matrix && (
            <ReconTable
              period={periodLabel(selected)}
              currency={matrix.presentationCurrency}
              entities={matrix.entities}
              rows={matrix.rows}
              runId={matrix.run.id}
            />
          )}
          {view === "cf" && cashFlow && (
            <CashFlowTable
              period={periodLabel(selected)}
              currency={cashFlow.presentationCurrency}
              lines={cashFlow.lines}
              priorMissing={!cashFlow.priorRunId}
            />
          )}
        </>
      )}
    </>
  );
}

function EmptyRun({ periodId, label }: { periodId: string; label: string }) {
  return (
    <Card className="items-center gap-3 py-16 text-center">
      <div className="flex size-12 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
        <FileBarChart2 className="size-6" />
      </div>
      <p className="font-medium">No consolidation results yet</p>
      <p className="max-w-md text-sm text-muted-foreground">
        Run consolidation for {label} first. Statements are built from that run.
      </p>
      <Link href={`/consolidation?period=${periodId}`} className="text-sm font-medium text-primary hover:underline">
        Go to consolidation
      </Link>
    </Card>
  );
}

function Tab({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${
        active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </Link>
  );
}

function Statement({
  title,
  currency,
  period,
  sections,
  runId,
  footer,
}: {
  title: string;
  currency: string;
  period: string;
  sections: { type: string; label: string; rows: ReportAccount[] }[];
  runId: string;
  footer: { label: string; amount: Decimal }[];
}) {
  return (
    <Card className="gap-0 overflow-hidden p-0">
      <div className="border-b px-6 py-5">
        <p className="text-xs font-semibold tracking-wider text-primary uppercase">{period}</p>
        <h2 className="mt-1 text-xl font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">Presented in {currency}. Click a line to drill down.</p>
      </div>
      {sections.map((section) => {
        if (!section.rows.length) return null;
        const subtotal = section.rows.reduce((s, r) => s.plus(displayAmount(r)), new Decimal(0));
        return (
          <div key={section.type}>
            <div className="bg-muted/50 px-6 py-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              {section.label}
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-24 ps-6">Code</TableHead>
                  <TableHead>Caption</TableHead>
                  <TableHead className="pe-6 text-right">{currency}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {section.rows.map((r) => {
                  const amount = displayAmount(r);
                  return (
                    <TableRow key={r.accountId} className="group">
                      <TableCell className="ps-6 font-mono text-xs">{r.code}</TableCell>
                      <TableCell>
                        <Link
                          href={`/reports/drilldown?run=${runId}&account=${r.accountId}`}
                          className="font-medium group-hover:text-primary group-hover:underline"
                        >
                          {r.name}
                        </Link>
                        {r.category && <div className="text-xs text-muted-foreground">{r.category}</div>}
                      </TableCell>
                      <TableCell className="pe-6 text-right tabular-nums">
                        <Link
                          href={`/reports/drilldown?run=${runId}&account=${r.accountId}`}
                          className="hover:text-primary hover:underline"
                        >
                          {formatAmount(amount)}
                        </Link>
                      </TableCell>
                    </TableRow>
                  );
                })}
                <TableRow className="bg-muted/30 font-medium">
                  <TableCell colSpan={2} className="ps-6">
                    Total {section.label.toLowerCase()}
                  </TableCell>
                  <TableCell className="pe-6 text-right tabular-nums">{formatAmount(subtotal)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        );
      })}
      {footer.length > 0 && (
        <div className="border-t bg-secondary/40 px-6 py-4">
          {footer.map((f) => (
            <div key={f.label} className="flex items-center justify-between py-1">
              <span className="font-semibold">{f.label}</span>
              <span className="text-lg font-semibold tabular-nums">{formatAmount(f.amount)}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function ReconTable({
  period,
  currency,
  entities,
  rows,
  runId,
}: {
  period: string;
  currency: string;
  entities: { id: string; code: string; name: string }[];
  rows: ReconRow[];
  runId: string;
}) {
  const activeEntities = entities.filter((e) => rows.some((r) => r.byEntity[e.id] && !r.byEntity[e.id]!.isZero()));

  return (
    <Card className="gap-0 overflow-hidden p-0">
      <div className="border-b px-6 py-5">
        <p className="text-xs font-semibold tracking-wider text-primary uppercase">{period}</p>
        <h2 className="mt-1 text-xl font-semibold">Consolidation reconciliation</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Company figures → intercompany eliminations → FX difference → other adjustments → consolidated ({currency}).
        </p>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="sticky start-0 z-10 min-w-48 bg-background ps-6">Account</TableHead>
              {activeEntities.map((e) => (
                <TableHead key={e.id} className="min-w-28 text-right" title={e.name}>
                  {e.code}
                </TableHead>
              ))}
              <TableHead className="min-w-28 text-right">Companies</TableHead>
              <TableHead className="min-w-28 text-right">IC elim.</TableHead>
              <TableHead className="min-w-28 text-right">FX diff.</TableHead>
              <TableHead className="min-w-28 text-right">Other adj.</TableHead>
              <TableHead className="min-w-32 pe-6 text-right font-semibold">Consolidated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const href = `/reports/drilldown?run=${runId}&account=${r.accountId}`;
              return (
                <TableRow key={r.accountId} className="group">
                  <TableCell className="sticky start-0 z-10 bg-background ps-6">
                    <Link href={href} className="font-medium group-hover:text-primary group-hover:underline">
                      <span className="font-mono text-xs text-muted-foreground">{r.code}</span> {r.name}
                    </Link>
                  </TableCell>
                  {activeEntities.map((e) => {
                    const raw = r.byEntity[e.id] ?? new Decimal(0);
                    const amt = displayRecon(r.type, raw);
                    return (
                      <TableCell key={e.id} className="text-right tabular-nums text-muted-foreground">
                        {raw.isZero() ? "" : formatAmount(amt)}
                      </TableCell>
                    );
                  })}
                  <TableCell className="text-right tabular-nums">{formatAmount(displayRecon(r.type, r.companyTotal))}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatAmount(displayRecon(r.type, r.intercompany))}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatAmount(displayRecon(r.type, r.fxDifference))}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatAmount(displayRecon(r.type, r.otherAdjustments))}</TableCell>
                  <TableCell className="pe-6 text-right font-medium tabular-nums">
                    <Link href={href} className="hover:text-primary hover:underline">
                      {formatAmount(displayRecon(r.type, r.consolidated))}
                    </Link>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

function CashFlowTable({
  period,
  currency,
  lines,
  priorMissing,
}: {
  period: string;
  currency: string;
  lines: CashFlowLine[];
  priorMissing: boolean;
}) {
  const sections: { key: CashFlowLine["section"]; title: string }[] = [
    { key: "operating", title: "Operating activities" },
    { key: "investing", title: "Investing activities" },
    { key: "financing", title: "Financing activities" },
    { key: "summary", title: "Cash summary" },
  ];

  return (
    <Card className="gap-0 overflow-hidden p-0">
      <div className="border-b px-6 py-5">
        <p className="text-xs font-semibold tracking-wider text-primary uppercase">{period}</p>
        <h2 className="mt-1 text-xl font-semibold">Consolidated statement of cash flows (indirect)</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Presented in {currency}. Built from period-on-period movement of classified accounts.
          {priorMissing && " Prior period not consolidated — opening cash and working-capital movements may be incomplete."}
        </p>
      </div>
      {sections.map((sec) => {
        const rows = lines.filter((l) => l.section === sec.key);
        if (!rows.length) return null;
        return (
          <div key={sec.key}>
            <div className="bg-muted/50 px-6 py-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              {sec.title}
            </div>
            <Table>
              <TableBody>
                {rows.map((l) => (
                  <TableRow key={l.key} className={sec.key === "summary" ? "font-medium" : undefined}>
                    <TableCell className="ps-6">{l.label}</TableCell>
                    <TableCell className="pe-6 text-right tabular-nums">{formatAmount(l.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        );
      })}
    </Card>
  );
}

function bsFooter(accounts: ReportAccount[]) {
  const assets = accounts.filter((a) => a.type === "asset").reduce((s, a) => s.plus(a.amount), new Decimal(0));
  const liabilities = accounts
    .filter((a) => a.type === "liability")
    .reduce((s, a) => s.plus(a.amount.neg()), new Decimal(0));
  const equity = accounts.filter((a) => a.type === "equity").reduce((s, a) => s.plus(a.amount.neg()), new Decimal(0));
  return [
    { label: "Total assets", amount: assets },
    { label: "Total liabilities and equity", amount: liabilities.plus(equity) },
  ];
}

function plFooter(accounts: ReportAccount[]) {
  const revenue = accounts.filter((a) => a.type === "revenue").reduce((s, a) => s.plus(a.amount.neg()), new Decimal(0));
  const expense = accounts.filter((a) => a.type === "expense").reduce((s, a) => s.plus(a.amount), new Decimal(0));
  return [{ label: "Profit / (loss) for the period", amount: revenue.minus(expense) }];
}
