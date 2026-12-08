import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Decimal from "decimal.js";
import { ArrowLeft, CornerDownRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatAmount, formatDateTime } from "@/lib/format";
import { getAccountDrilldown, STAGE_LABELS } from "@/lib/reports";
import { requirePage } from "@/lib/session";

export default async function DrilldownPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const params = await searchParams;
  const runId = typeof params.run === "string" ? params.run : null;
  const accountId = typeof params.account === "string" ? params.account : null;
  if (!runId || !accountId) redirect("/reports");

  const data = await getAccountDrilldown(current.orgId, runId, accountId);
  if (!data) notFound();

  const byStage = new Map<string, typeof data.lines>();
  for (const l of data.lines) {
    byStage.set(l.stage, [...(byStage.get(l.stage) ?? []), l]);
  }

  return (
    <>
      <Link
        href={`/reports?period=${data.run.periodId}`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back to reports
      </Link>

      <div className="mb-6">
        <p className="mb-1.5 text-xs font-semibold tracking-wider text-primary uppercase">Drill-down</p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">
            <span className="font-mono text-xl text-muted-foreground">{data.account.code}</span> {data.account.name}
          </h1>
          <Badge variant="outline">{data.account.type}</Badge>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          From consolidation run {formatDateTime(data.run.createdAt)}
          {data.run.preview ? " · preview" : ""} · every line below contributed to the group figure
        </p>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card size="sm" className="px-4">
          <p className="text-sm text-muted-foreground">Group total ({current.presentationCurrency})</p>
          <p className="text-2xl font-semibold tabular-nums">{formatAmount(data.total)}</p>
        </Card>
        <Card size="sm" className="px-4">
          <p className="text-sm text-muted-foreground">Contributing lines</p>
          <p className="text-2xl font-semibold tabular-nums">{data.lines.length}</p>
        </Card>
        <Card size="sm" className="px-4">
          <p className="text-sm text-muted-foreground">Stages</p>
          <p className="text-2xl font-semibold tabular-nums">{byStage.size}</p>
        </Card>
      </div>

      <div className="space-y-6">
        {[...byStage.entries()].map(([stage, lines]) => {
          const stageTotal = lines.reduce((s, l) => s.plus(l.amount), new Decimal(0));
          return (
            <Card key={stage} className="gap-0 p-0">
              <div className="flex items-center justify-between border-b px-4 py-3">
                <h2 className="font-semibold">{STAGE_LABELS[stage] ?? stage}</h2>
                <span className="text-sm tabular-nums text-muted-foreground">
                  {lines.length} line{lines.length === 1 ? "" : "s"}
                </span>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="ps-4">Entity</TableHead>
                    <TableHead>Note</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead className="text-right">Local</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                    <TableHead className="pe-4 text-right">{current.presentationCurrency}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="ps-4">
                        {l.entityCode ? (
                          <div>
                            <div className="font-mono text-xs text-muted-foreground">{l.entityCode}</div>
                            <div className="text-sm">{l.entityName}</div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">Group</span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-sm text-sm">{l.note}</TableCell>
                      <TableCell>
                        {l.sourceDetail ? (
                          <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
                            <CornerDownRight className="mt-0.5 size-3.5 shrink-0" />
                            <span>{l.sourceDetail}</span>
                          </div>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {l.localAmount ? formatAmount(l.localAmount) : "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {l.rate ? Number(l.rate).toString() : "—"}
                      </TableCell>
                      <TableCell className="pe-4 text-right font-medium tabular-nums">
                        {formatAmount(l.amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-muted/30 font-medium">
                    <TableCell colSpan={5} className="ps-4">
                      Stage total
                    </TableCell>
                    <TableCell className="pe-4 text-right tabular-nums">{formatAmount(stageTotal)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </Card>
          );
        })}
      </div>
    </>
  );
}
