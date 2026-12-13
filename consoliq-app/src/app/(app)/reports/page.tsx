import Link from "next/link";
import { Fragment } from "react";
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
  getReconciliationMatrix,
  type CashFlowLine,
  type ReconEntityCol,
  type ReconRow,
  type ReportAccount,
} from "@/lib/reports";
import { resolvePeriod } from "@/lib/periods";
import { requirePage } from "@/lib/session";

const BS_TYPES = ["asset", "liability", "equity"] as const;
const PL_TYPES = ["revenue", "expense"] as const;
const TYPE_LABELS: Record<string, string> = {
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

/** Statement presentation: assets/expenses as debit-positive; liabilities/equity/revenue as credit-positive. */
function displayRecon(type: ReportAccount["type"], amount: Decimal) {
  if (type === "asset" || type === "expense") return amount;
  return amount.neg();
}

function cellAmount(type: ReportAccount["type"], amount: Decimal, blankZero = true) {
  if (blankZero && amount.isZero()) return "";
  return formatAmount(displayRecon(type, amount));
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
  const ccy = current.presentationCurrency;

  const header = (
    <PageHeader
      eyebrow="Output"
      title="Financial statements"
      description="Entity balances through eliminations, NCI, FX, and adjustments to the group total. Click any figure to drill down."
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

  const [matrix, cashFlow] = await Promise.all([
    view === "cf"
      ? Promise.resolve(null)
      : getReconciliationMatrix(current.orgId, selected.id, ccy),
    view === "cf"
      ? getCashFlowStatement(current.orgId, selected.id, ccy)
      : Promise.resolve(null),
  ]);

  const runMeta = matrix?.run ?? cashFlow?.run;

  return (
    <>
      {header}

      {!runMeta ? (
        <EmptyRun periodId={selected.id} label={periodLabel(selected)} />
      ) : (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Tab href={`/reports?period=${selected.id}&view=bs`} active={view === "bs"} label="Financial position" />
              <Tab href={`/reports?period=${selected.id}&view=pl`} active={view === "pl"} label="Profit or loss" />
              <Tab href={`/reports?period=${selected.id}&view=recon`} active={view === "recon"} label="Full reconciliation" />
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

          {view === "bs" && matrix && (
            <DetailedMatrix
              title="Consolidated statement of financial position"
              period={periodLabel(selected)}
              currency={ccy}
              entities={matrix.entities}
              rows={matrix.rows}
              runId={matrix.run.id}
              sectionTypes={[...BS_TYPES]}
              footerMode="bs"
            />
          )}
          {view === "pl" && matrix && (
            <DetailedMatrix
              title="Consolidated statement of profit or loss"
              period={periodLabel(selected)}
              currency={ccy}
              entities={matrix.entities}
              rows={matrix.rows}
              runId={matrix.run.id}
              sectionTypes={[...PL_TYPES]}
              footerMode="pl"
            />
          )}
          {view === "recon" && matrix && (
            <DetailedMatrix
              title="Consolidation reconciliation"
              period={periodLabel(selected)}
              currency={ccy}
              entities={matrix.entities}
              rows={matrix.rows}
              runId={matrix.run.id}
              sectionTypes={[...BS_TYPES, ...PL_TYPES]}
              footerMode="none"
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
        Run consolidation for {label} first. The detailed worksheet is built from that run.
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

function sumCol(rows: ReconRow[], pick: (r: ReconRow) => Decimal, typeHint: ReportAccount["type"]) {
  // Totals for BS assets use asset presentation; for mixed sections we sum display amounts per row type.
  return rows.reduce((s, r) => s.plus(displayRecon(r.type, pick(r))), new Decimal(0));
}

function DetailedMatrix({
  title,
  period,
  currency,
  entities,
  rows,
  runId,
  sectionTypes,
  footerMode,
}: {
  title: string;
  period: string;
  currency: string;
  entities: ReconEntityCol[];
  rows: ReconRow[];
  runId: string;
  sectionTypes: ReportAccount["type"][];
  footerMode: "bs" | "pl" | "none";
}) {
  const scoped = rows.filter((r) => sectionTypes.includes(r.type));
  const activeEntities = entities.filter((e) =>
    scoped.some((r) => r.byEntity[e.id] && !r.byEntity[e.id]!.isZero()),
  );

  const adjCols = [
    { key: "ic" as const, label: "IC eliminations", hint: "Intercompany", className: "bg-rose-50 dark:bg-rose-950/30" },
    { key: "nci" as const, label: "NCI", hint: "Minority share", className: "bg-violet-50 dark:bg-violet-950/30" },
    {
      key: "fx" as const,
      label: "Exchange diff.",
      hint: "Translation (OCI)",
      className: "bg-slate-100 dark:bg-slate-900/40",
    },
    {
      key: "other" as const,
      label: "Other adjustments",
      hint: "Manual entries",
      className: "bg-amber-50 dark:bg-amber-950/25",
    },
  ];

  function adjValue(r: ReconRow, key: (typeof adjCols)[number]["key"]) {
    if (key === "ic") return r.intercompany;
    if (key === "nci") return r.nci;
    if (key === "fx") return r.fxDifference;
    return r.otherAdjustments;
  }

  return (
    <Card className="gap-0 overflow-hidden p-0">
      <div className="border-b px-6 py-5">
        <p className="text-xs font-semibold tracking-wider text-primary uppercase">{period}</p>
        <h2 className="mt-1 text-xl font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Entity columns are translated to {currency}. Adjustments then bridge to the consolidated total.
        </p>
      </div>

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-primary/5 hover:bg-primary/5">
              <TableHead className="sticky start-0 z-20 min-w-56 bg-primary/5 ps-4">Account</TableHead>
              {activeEntities.map((e) => (
                <TableHead key={e.id} className="min-w-28 text-right" title={e.name}>
                  <div className="font-semibold">{e.code}</div>
                  <div className="text-[10px] font-normal tracking-normal text-muted-foreground normal-case">
                    {e.currency} → {currency}
                  </div>
                </TableHead>
              ))}
              {adjCols.map((c) => (
                <TableHead key={c.key} className={`min-w-28 text-right ${c.className}`}>
                  <div className="font-semibold">{c.label}</div>
                  <div className="text-[10px] font-normal tracking-normal text-muted-foreground normal-case">
                    {c.hint}
                  </div>
                </TableHead>
              ))}
              <TableHead className="min-w-32 pe-4 text-right font-semibold">
                Consolidated
                <div className="text-[10px] font-normal tracking-normal text-muted-foreground normal-case">
                  {currency}
                </div>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sectionTypes.map((type) => {
              const sectionRows = scoped.filter((r) => r.type === type).sort((a, b) => a.code.localeCompare(b.code));
              if (!sectionRows.length) return null;

              const totalEntity = (eid: string) =>
                sectionRows.reduce((s, r) => s.plus(displayRecon(r.type, r.byEntity[eid] ?? new Decimal(0))), new Decimal(0));
              const totalAdj = (key: (typeof adjCols)[number]["key"]) =>
                sectionRows.reduce((s, r) => s.plus(displayRecon(r.type, adjValue(r, key))), new Decimal(0));
              const totalConsol = sumCol(sectionRows, (r) => r.consolidated, type);

              const colCount = 1 + activeEntities.length + adjCols.length + 1;

              return (
                <Fragment key={type}>
                  <TableRow className="bg-muted/60 hover:bg-muted/60">
                    <TableCell
                      colSpan={colCount}
                      className="sticky start-0 z-10 bg-muted/60 ps-4 py-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase"
                    >
                      {TYPE_LABELS[type]}
                    </TableCell>
                  </TableRow>
                  {sectionRows.map((r) => {
                    const href = `/reports/drilldown?run=${runId}&account=${r.accountId}`;
                    return (
                      <TableRow key={r.accountId} className="group">
                        <TableCell className="sticky start-0 z-10 bg-background ps-4">
                          <Link href={href} className="group-hover:text-primary group-hover:underline">
                            <span className="font-mono text-xs text-muted-foreground">{r.code}</span>
                            <span className="ms-1.5 font-medium">{r.name}</span>
                          </Link>
                        </TableCell>
                        {activeEntities.map((e) => {
                          const raw = r.byEntity[e.id] ?? new Decimal(0);
                          return (
                            <TableCell key={e.id} className="text-right tabular-nums text-sm text-muted-foreground">
                              {cellAmount(r.type, raw)}
                            </TableCell>
                          );
                        })}
                        {adjCols.map((c) => {
                          const raw = adjValue(r, c.key);
                          return (
                            <TableCell
                              key={c.key}
                              className={`text-right tabular-nums text-sm ${c.className}`}
                            >
                              {cellAmount(r.type, raw)}
                            </TableCell>
                          );
                        })}
                        <TableCell className="pe-4 text-right font-medium tabular-nums text-sm">
                          <Link href={href} className="hover:text-primary hover:underline">
                            {formatAmount(displayRecon(r.type, r.consolidated))}
                          </Link>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  <TableRow className="bg-muted/40 font-semibold hover:bg-muted/40">
                    <TableCell className="sticky start-0 z-10 bg-muted/40 ps-4">
                      Total {TYPE_LABELS[type].toLowerCase()}
                    </TableCell>
                    {activeEntities.map((e) => (
                      <TableCell key={e.id} className="text-right tabular-nums text-sm">
                        {formatAmount(totalEntity(e.id))}
                      </TableCell>
                    ))}
                    {adjCols.map((c) => (
                      <TableCell key={c.key} className={`text-right tabular-nums text-sm ${c.className}`}>
                        {formatAmount(totalAdj(c.key))}
                      </TableCell>
                    ))}
                    <TableCell className="pe-4 text-right tabular-nums text-sm">{formatAmount(totalConsol)}</TableCell>
                  </TableRow>
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {footerMode === "bs" && (
        <MatrixFooter
          lines={[
            {
              label: "Total assets",
              amount: sumCol(
                scoped.filter((r) => r.type === "asset"),
                (r) => r.consolidated,
                "asset",
              ),
            },
            {
              label: "Total liabilities and equity",
              amount: sumCol(
                scoped.filter((r) => r.type === "liability" || r.type === "equity"),
                (r) => r.consolidated,
                "liability",
              ),
            },
          ]}
        />
      )}
      {footerMode === "pl" && (
        <MatrixFooter
          lines={[
            {
              label: "Profit / (loss) for the period",
              amount: sumCol(
                scoped.filter((r) => r.type === "revenue"),
                (r) => r.consolidated,
                "revenue",
              ).minus(
                sumCol(
                  scoped.filter((r) => r.type === "expense"),
                  (r) => r.consolidated,
                  "expense",
                ),
              ),
            },
          ]}
        />
      )}
    </Card>
  );
}

function MatrixFooter({ lines }: { lines: { label: string; amount: Decimal }[] }) {
  return (
    <div className="border-t bg-secondary/40 px-6 py-4">
      {lines.map((f) => (
        <div key={f.label} className="flex items-center justify-between py-1">
          <span className="font-semibold">{f.label}</span>
          <span className="text-lg font-semibold tabular-nums">{formatAmount(f.amount)}</span>
        </div>
      ))}
    </div>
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
          {priorMissing &&
            " Prior period not consolidated — opening cash and working-capital movements may be incomplete."}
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
