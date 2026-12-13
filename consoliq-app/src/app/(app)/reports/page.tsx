import Link from "next/link";
import { Download, FileBarChart2 } from "lucide-react";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { BalanceSheetStatement, IncomeStatement } from "@/components/financial-statement";
import { formatAmount, periodLabel } from "@/lib/format";
import { getLatestReport, type CashFlowLine } from "@/lib/reports";
import { resolvePeriod } from "@/lib/periods";
import { getT } from "@/i18n/get-locale";
import { requirePage } from "@/lib/session";

type View = "bs" | "pl";

function parseView(v: string | string[] | undefined): View {
  if (v === "pl") return v;
  return "bs";
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const { t } = await getT();
  const params = await searchParams;
  const { periods, selected } = await resolvePeriod(current.orgId, params.period);
  const view = parseView(params.view);
  const ccy = current.presentationCurrency;

  const header = (
    <PageHeader
      eyebrow={t("pages.outputEyebrow")}
      title={t("pages.reportsTitle")}
      description={t("pages.reportsDesc")}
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
              {t("common.exportExcel")}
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

  const bundle = await getLatestReport(current.orgId, selected.id, ccy);
  const runMeta = bundle?.run;
  const period = periodLabel(selected);
  const base = `/reports?period=${selected.id}`;

  return (
    <>
      {header}

      {!runMeta ? (
        <EmptyRun periodId={selected.id} label={period} t={t} />
      ) : (
        <>
          <div className="mb-6 flex w-fit gap-1 rounded-lg bg-muted p-1">
            <Tab href={`${base}&view=bs`} active={view === "bs"} label={t("reports.tabBs")} />
            <Tab href={`${base}&view=pl`} active={view === "pl"} label={t("reports.tabPl")} />
          </div>

          {view === "bs" && bundle && (
            <BalanceSheetStatement
              orgName={current.orgName}
              period={period}
              accounts={bundle.accounts}
              runId={bundle.run.id}
            />
          )}
          {view === "pl" && bundle && (
            <IncomeStatement
              orgName={current.orgName}
              period={period}
              accounts={bundle.accounts}
              runId={bundle.run.id}
            />
          )}
        </>
      )}
    </>
  );
}

function EmptyRun({
  periodId,
  label,
  t,
}: {
  periodId: string;
  label: string;
  t: (key: string, vars?: Record<string, string | number>) => string;
}) {
  return (
    <Card className="items-center gap-3 py-16 text-center">
      <div className="flex size-12 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
        <FileBarChart2 className="size-6" />
      </div>
      <p className="font-medium">{t("reports.emptyTitle")}</p>
      <p className="max-w-md text-sm text-muted-foreground">{t("reports.emptyBody", { period: label })}</p>
      <Link href={`/consolidation?period=${periodId}`} className="text-sm font-medium text-primary hover:underline">
        {t("reports.goCons")}
      </Link>
    </Card>
  );
}

function Tab({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
        active ? "bg-background font-medium shadow-xs" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </Link>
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
      <div className="border-b px-6 py-4">
        <h2 className="text-base font-semibold">Consolidated statement of cash flows</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {period} · {currency}
          {priorMissing && " · Prior period not consolidated — opening cash may be incomplete."}
        </p>
      </div>
      {sections.map((sec) => {
        const rows =
          sec.key === "summary"
            ? lines.filter((l) => l.section === sec.key)
            : lines.filter((l) => l.section === sec.key && !l.amount.isZero());
        if (!rows.length) return null;
        return (
          <div key={sec.key}>
            <div className="bg-sky-50 px-6 py-2 text-[13px] font-semibold text-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
              {sec.title}
            </div>
            <Table>
              <TableBody>
                {rows.map((l) => (
                  <TableRow key={l.key} className={sec.key === "summary" ? "font-semibold" : undefined}>
                    <TableCell className="ps-6">{l.label}</TableCell>
                    <TableCell className="pe-6 text-right tabular-nums">
                      {l.amount.isZero() ? <span className="text-muted-foreground/50">–</span> : formatAmount(l.amount)}
                    </TableCell>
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
