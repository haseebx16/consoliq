import Link from "next/link";
import Decimal from "decimal.js";
import { and, desc, eq } from "drizzle-orm";
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Circle,
  Layers,
  Play,
  RefreshCw,
} from "lucide-react";
import { db } from "@/db";
import {
  consolidationLines,
  consolidationRuns,
  entities,
  fxRates,
  groupAccounts,
  trialBalances,
  user,
} from "@/db/schema";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { REQUIRED_TAGS } from "@/lib/consolidation/engine";
import { loadAndConsolidate } from "@/lib/consolidation/load";
import { formatAmount, formatDateTime, periodLabel } from "@/lib/format";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/periods";
import { requirePage } from "@/lib/session";
import { RunControls } from "./run-controls";

const STAGE_LABELS: Record<string, string> = {
  translated: "Translated",
  translation_difference: "FX difference",
  intercompany_elimination: "IC elimination",
  investment_elimination: "Investment elim.",
  minority_interest: "NCI",
  adjustment: "Adjustment",
  local: "Local",
};

const TYPE_ORDER = ["asset", "liability", "equity", "revenue", "expense"] as const;
const TYPE_LABELS = {
  asset: "Assets",
  liability: "Liabilities",
  equity: "Equity",
  revenue: "Revenue",
  expense: "Expenses",
};

export default async function ConsolidationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const { period: requested } = await searchParams;
  const { periods, selected } = await resolvePeriod(current.orgId, requested);
  const canRun = can(current.role, "consolidation.run");

  const header = (
    <PageHeader
      eyebrow="Close"
      title="Consolidation"
      description="Translate to SAR, match intercompany, eliminate investments, and compute non-controlling interest. Every figure stays linked to its source."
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

  const [entityRows, accounts, rates, tbs, latestRun] = await Promise.all([
    db.select().from(entities).where(and(eq(entities.orgId, current.orgId), eq(entities.active, true))),
    db.select().from(groupAccounts).where(eq(groupAccounts.orgId, current.orgId)),
    db.select().from(fxRates).where(eq(fxRates.periodId, selected.id)),
    db
      .select({ entityId: trialBalances.entityId, status: trialBalances.status })
      .from(trialBalances)
      .where(eq(trialBalances.periodId, selected.id)),
    db
      .select()
      .from(consolidationRuns)
      .where(and(eq(consolidationRuns.orgId, current.orgId), eq(consolidationRuns.periodId, selected.id)))
      .orderBy(desc(consolidationRuns.createdAt))
      .limit(1)
      .then((r) => r[0] ?? null),
  ]);

  const tagged = new Set(accounts.filter((a) => a.systemTag).map((a) => a.systemTag));
  const missingTags = REQUIRED_TAGS.filter((t) => !tagged.has(t));
  const foreign = [...new Set(entityRows.map((e) => e.functionalCurrency))].filter(
    (c) => c !== current.presentationCurrency,
  );
  const rateCcy = new Set(rates.map((r) => r.currency));
  const missingRates = foreign.filter((c) => !rateCcy.has(c));
  const tbByEntity = new Map(tbs.map((t) => [t.entityId, t]));
  const approved = entityRows.filter((e) => tbByEntity.get(e.id)?.status === "approved");
  const uploaded = entityRows.filter((e) => tbByEntity.has(e.id));
  const periodOpen = selected.status === "open";

  const checks = [
    {
      ok: accounts.length > 0,
      label: "Group chart of accounts",
      detail: accounts.length ? `${accounts.length} accounts` : "Not set up",
      href: "/accounts",
    },
    {
      ok: missingTags.length === 0,
      label: "System accounts tagged",
      detail: missingTags.length
        ? `Missing: ${missingTags.map((t) => t.replaceAll("_", " ")).join(", ")}`
        : "All required roles assigned",
      href: "/accounts",
    },
    {
      ok: missingRates.length === 0,
      label: "FX rates",
      detail: foreign.length
        ? missingRates.length
          ? `Missing: ${missingRates.join(", ")}`
          : `${foreign.length} currenc${foreign.length === 1 ? "y" : "ies"} entered`
        : "All entities report in SAR",
      href: `/fx?period=${selected.id}`,
    },
    {
      ok: approved.length > 0,
      label: "Approved trial balances",
      detail: `${approved.length} of ${entityRows.length} entities approved (${uploaded.length} uploaded)`,
      href: `/trial-balances?period=${selected.id}`,
    },
  ];
  const ready = checks.every((c) => c.ok);

  let runByName: string | null = null;
  let resultRows: {
    accountId: string;
    code: string;
    name: string;
    type: string;
    category: string | null;
    amount: Decimal;
  }[] = [];
  let stageRows: { stage: string; count: number }[] = [];
  let liveIc: {
    entityA: string;
    entityB: string;
    kind: string;
    sideA: string;
    sideB: string;
    difference: string;
    matched: boolean;
  }[] = [];

  if (latestRun) {
    const [runner] = await db.select({ name: user.name }).from(user).where(eq(user.id, latestRun.runBy));
    runByName = runner?.name ?? null;

    const lines = await db
      .select({
        accountId: consolidationLines.groupAccountId,
        stage: consolidationLines.stage,
        amount: consolidationLines.amount,
        code: groupAccounts.code,
        name: groupAccounts.name,
        type: groupAccounts.type,
        category: groupAccounts.category,
      })
      .from(consolidationLines)
      .innerJoin(groupAccounts, eq(groupAccounts.id, consolidationLines.groupAccountId))
      .where(eq(consolidationLines.runId, latestRun.id));

    const byAccount = new Map<string, (typeof resultRows)[number]>();
    const byStage = new Map<string, number>();
    for (const l of lines) {
      const amt = new Decimal(l.amount);
      const prev = byAccount.get(l.accountId);
      if (prev) prev.amount = prev.amount.plus(amt);
      else {
        byAccount.set(l.accountId, {
          accountId: l.accountId,
          code: l.code,
          name: l.name,
          type: l.type,
          category: l.category,
          amount: amt,
        });
      }
      byStage.set(l.stage, (byStage.get(l.stage) ?? 0) + 1);
    }
    resultRows = [...byAccount.values()]
      .filter((r) => !r.amount.isZero())
      .sort((a, b) => a.code.localeCompare(b.code));
    stageRows = [...byStage.entries()].map(([stage, count]) => ({ stage, count }));

    const { result } = await loadAndConsolidate(current.orgId, selected.id, current.presentationCurrency, {
      includeUnapproved: latestRun.preview,
    });
    const code = new Map(entityRows.map((e) => [e.id, e.code]));
    liveIc = result.icPairs.map((p) => ({
      entityA: code.get(p.entityA) ?? "?",
      entityB: code.get(p.entityB) ?? "?",
      kind: p.kind,
      sideA: p.sideA.toFixed(2),
      sideB: p.sideB.toFixed(2),
      difference: p.difference.toFixed(2),
      matched: p.difference.abs().lte("0.01"),
    }));
  }

  return (
    <>
      {header}

      <div className="mb-6 grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="text-lg">Readiness</CardTitle>
            <CardDescription>
              {periodLabel(selected)} · {current.presentationCurrency} presentation
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {checks.map((c) => (
              <Link
                key={c.label}
                href={c.href}
                className="flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-muted/60"
              >
                {c.ok ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                ) : (
                  <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium">{c.label}</p>
                  <p className={`text-xs ${c.ok ? "text-muted-foreground" : "text-amber-600"}`}>{c.detail}</p>
                </div>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-lg">Run</CardTitle>
            <CardDescription>
              {periodOpen
                ? ready
                  ? "Everything needed for a final run is ready."
                  : "You can still run a preview with unapproved trial balances."
                : "This period is locked. Results are read-only."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {canRun && periodOpen ? (
              <RunControls periodId={selected.id} canFinal={ready} hasUploaded={uploaded.length > 0} />
            ) : (
              <p className="text-sm text-muted-foreground">
                {periodOpen ? "Only a Group Controller can run consolidations." : "Period locked."}
              </p>
            )}
            {latestRun && (
              <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                <div className="flex items-center gap-2">
                  <RefreshCw className="size-3.5 text-muted-foreground" />
                  <span className="font-medium">Latest run</span>
                  {latestRun.preview ? <Badge variant="secondary">Preview</Badge> : <Badge>Final</Badge>}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {runByName} · {formatDateTime(latestRun.createdAt)} ·{" "}
                  {(latestRun.entityIds as string[]).length} entities
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {latestRun?.warnings?.length ? (
        <Card className="mb-6 border-amber-200 bg-amber-50/50">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base text-amber-800">
              <AlertTriangle className="size-4" />
              Warnings from latest run
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-inside list-disc space-y-1 text-sm text-amber-900">
              {(latestRun.warnings as string[]).map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {latestRun ? (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {stageRows.map((s) => (
              <Card key={s.stage} size="sm" className="px-4">
                <p className="text-sm text-muted-foreground">{STAGE_LABELS[s.stage] ?? s.stage}</p>
                <p className="text-2xl font-semibold tabular-nums">{s.count}</p>
                <p className="text-xs text-muted-foreground">lines</p>
              </Card>
            ))}
          </div>

          <Card className="mb-6 gap-0 p-0">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="size-4 text-primary" />
                <h2 className="font-semibold">Intercompany matching</h2>
              </div>
              <span className="text-xs text-muted-foreground">
                {liveIc.filter((p) => p.matched).length} matched · {liveIc.filter((p) => !p.matched).length} breaks
              </span>
            </div>
            {liveIc.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                No intercompany balances in this run.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="ps-4">Pair</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Side A</TableHead>
                    <TableHead className="text-right">Side B</TableHead>
                    <TableHead className="text-right">Difference</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {liveIc.map((p) => (
                    <TableRow key={`${p.entityA}-${p.entityB}-${p.kind}`}>
                      <TableCell className="ps-4 font-medium">
                        {p.entityA} ↔ {p.entityB}
                      </TableCell>
                      <TableCell>{p.kind === "profit_and_loss" ? "P&L" : "Balance sheet"}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatAmount(p.sideA)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatAmount(p.sideB)}</TableCell>
                      <TableCell
                        className={`text-right tabular-nums ${p.matched ? "" : "font-medium text-amber-600"}`}
                      >
                        {formatAmount(p.difference)}
                      </TableCell>
                      <TableCell>
                        {p.matched ? <Badge>Matched</Badge> : <Badge variant="destructive">Break</Badge>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>

          <Card className="gap-0 p-0">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div className="flex items-center gap-2">
                <Layers className="size-4 text-primary" />
                <h2 className="font-semibold">Consolidated trial balance</h2>
              </div>
              <span className="text-xs text-muted-foreground">{current.presentationCurrency}</span>
            </div>
            {TYPE_ORDER.map((type) => {
              const rows = resultRows.filter((r) => r.type === type);
              if (!rows.length) return null;
              const subtotal = rows.reduce((s, r) => s.plus(r.amount), new Decimal(0));
              return (
                <div key={type}>
                  <div className="bg-muted/50 px-4 py-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                    {TYPE_LABELS[type]}
                  </div>
                  <Table>
                    <TableBody>
                      {rows.map((r) => (
                        <TableRow key={r.accountId}>
                          <TableCell className="w-24 ps-4 font-mono text-xs">{r.code}</TableCell>
                          <TableCell>
                            <div className="font-medium">{r.name}</div>
                            {r.category && <div className="text-xs text-muted-foreground">{r.category}</div>}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {r.amount.isPositive() ? formatAmount(r.amount) : ""}
                          </TableCell>
                          <TableCell className="pe-4 text-right tabular-nums">
                            {r.amount.isNegative() ? formatAmount(r.amount.abs()) : ""}
                          </TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="bg-muted/30 font-medium">
                        <TableCell colSpan={2} className="ps-4">
                          Subtotal
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {subtotal.isPositive() ? formatAmount(subtotal) : ""}
                        </TableCell>
                        <TableCell className="pe-4 text-right tabular-nums">
                          {subtotal.isNegative() ? formatAmount(subtotal.abs()) : ""}
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              );
            })}
          </Card>
        </>
      ) : (
        <Card className="items-center gap-3 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
            <Play className="size-6" />
          </div>
          <p className="font-medium">No consolidation run yet</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Approve entity trial balances, enter FX rates, then run the consolidation. Results and intercompany
            matching will appear here.
          </p>
        </Card>
      )}
    </>
  );
}
