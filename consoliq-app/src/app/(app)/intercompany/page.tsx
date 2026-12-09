import Link from "next/link";
import { ArrowLeftRight, ArrowRight, AlertTriangle, CheckCircle2 } from "lucide-react";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatAmount, formatDateTime, periodLabel } from "@/lib/format";
import { getIntercompanyWorkspace } from "@/lib/intercompany";
import { resolvePeriod } from "@/lib/periods";
import { requirePage } from "@/lib/session";

export default async function IntercompanyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const { period: requested } = await searchParams;
  const { periods, selected } = await resolvePeriod(current.orgId, requested);

  if (!selected) {
    return (
      <>
        <PageHeader
          eyebrow="Close"
          title="Intercompany"
          description="See deals between companies in the group, match them, and spot breaks before consolidation eliminates them."
        />
        <NoPeriod />
      </>
    );
  }

  const workspace = await getIntercompanyWorkspace(
    current.orgId,
    selected.id,
    current.presentationCurrency,
  );
  const breaks = workspace.pairs.filter((p) => !p.matched);
  const matched = workspace.pairs.filter((p) => p.matched);

  return (
    <>
      <PageHeader
        eyebrow="Close"
        title="Intercompany"
        description="When two companies in the group trade with each other, those balances cancel in consolidation. This page shows what’s tagged, what matches, and what doesn’t."
        actions={
          <PeriodPicker
            periods={periods.map((p) => ({ id: p.id, label: periodLabel(p), locked: p.status === "locked" }))}
            selectedId={selected.id}
          />
        }
      />

      <Card className="mb-6 border-primary/20 bg-primary/5">
        <CardContent className="space-y-2 py-4 text-sm leading-relaxed">
          <p className="font-medium text-foreground">In plain English</p>
          <p className="text-muted-foreground">
            HOLD might owe money to PKCO (or sell to it). From the <em>group’s</em> point of view that’s one pocket paying
            another — not real external profit or debt. So we tag those lines with an <strong>IC partner</strong>, match
            HOLD’s side to PKCO’s side, and at consolidation we <strong>eliminate</strong> them. If the two sides don’t
            equal, that’s a <strong>break</strong> you need to fix (wrong amount, missing partner, or timing).
          </p>
        </CardContent>
      </Card>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="IC lines tagged" value={String(workspace.balances.length)} hint={`Period ${periodLabel(selected)}`} />
        <Stat label="Pairs matched" value={String(matched.length)} hint="Sides cancel within 0.01" />
        <Stat
          label="Breaks"
          value={String(breaks.length)}
          hint={breaks.length ? "Sides don’t cancel" : "All clear"}
          warn={breaks.length > 0}
        />
        <Stat
          label="Missing partner"
          value={String(workspace.missingPartner.length)}
          hint="IC account with no counterparty"
          warn={workspace.missingPartner.length > 0}
        />
      </div>

      {workspace.missingPartner.length > 0 && (
        <Card className="mb-6 gap-0 overflow-hidden border-amber-200 p-0">
          <CardHeader className="border-b bg-amber-50/80">
            <CardTitle className="flex items-center gap-2 text-base text-amber-900">
              <AlertTriangle className="size-4" />
              Needs an IC partner
            </CardTitle>
            <CardDescription className="text-amber-800/80">
              These lines are on intercompany group accounts but have no partner entity. Open the TB and set IC partner.
            </CardDescription>
          </CardHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-4">Entity</TableHead>
                <TableHead>Local account</TableHead>
                <TableHead>Group account</TableHead>
                <TableHead className="text-right">Net (local)</TableHead>
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {workspace.missingPartner.map((b) => (
                <TableRow key={b.lineId}>
                  <TableCell className="ps-4 font-mono text-xs">{b.entityCode}</TableCell>
                  <TableCell>
                    <span className="font-mono text-xs text-muted-foreground">{b.accountCode}</span> {b.accountName}
                  </TableCell>
                  <TableCell className="text-sm">
                    {b.groupCode ? `${b.groupCode} · ${b.groupName}` : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatAmount(b.net)} {b.currency}
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/trial-balances/${b.tbId}`}
                      className="inline-flex items-center gap-1 px-2 text-sm font-medium text-primary hover:underline"
                    >
                      Fix <ArrowRight className="size-3.5" />
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card className="gap-0 overflow-hidden p-0">
          <CardHeader className="border-b">
            <CardTitle className="text-lg">Pair matching</CardTitle>
            <CardDescription>
              Each pair is two entities. In a perfect world side A + side B ≈ 0 ({current.presentationCurrency}).
            </CardDescription>
          </CardHeader>
          {workspace.pairs.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              No partner-tagged IC lines yet. Tag partners on trial balances first.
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
                {workspace.pairs.map((p) => (
                  <TableRow key={p.key} className={p.matched ? "" : "bg-amber-50/50"}>
                    <TableCell className="ps-4 font-medium">
                      {p.entityA} ↔ {p.entityB}
                      <p className="text-xs font-normal text-muted-foreground">{p.lineCount} lines</p>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {p.kind === "profit_and_loss" ? "P&L" : "Balance sheet"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-sm">{formatAmount(p.sideA)}</TableCell>
                    <TableCell className="text-right tabular-nums text-sm">{formatAmount(p.sideB)}</TableCell>
                    <TableCell
                      className={`text-right tabular-nums text-sm font-medium ${p.matched ? "" : "text-amber-700"}`}
                    >
                      {formatAmount(p.difference)}
                    </TableCell>
                    <TableCell>
                      {p.matched ? (
                        <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                          <CheckCircle2 className="size-3" /> Matched
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="border-amber-400 text-amber-800">
                          Break
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>

        <Card className="gap-0 overflow-hidden p-0">
          <CardHeader className="border-b">
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle className="text-lg">Latest consolidation</CardTitle>
                <CardDescription>
                  {workspace.run
                    ? `Run ${formatDateTime(workspace.run.createdAt)}${workspace.run.preview ? " · preview" : ""}`
                    : "No consolidation run for this period yet"}
                </CardDescription>
              </div>
              <Link
                href="/consolidation"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Consolidate <ArrowRight className="size-3.5" />
              </Link>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 py-5">
            {!workspace.run ? (
              <p className="text-sm text-muted-foreground">
                After you run consolidation, eliminations and remaining IC breaks show up here.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-muted/50 px-3 py-2">
                    <p className="text-xs text-muted-foreground">Eliminations posted</p>
                    <p className="text-xl font-semibold tabular-nums">{workspace.run.eliminations}</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 px-3 py-2">
                    <p className="text-xs text-muted-foreground">Breaks to suspense</p>
                    <p className="text-xl font-semibold tabular-nums">{workspace.run.breaks.length}</p>
                  </div>
                </div>
                {workspace.run.breaks.length > 0 && (
                  <ul className="space-y-2 text-sm">
                    {workspace.run.breaks.map((b, i) => (
                      <li key={i} className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
                        <p className="font-medium text-amber-900">{b.note ?? "IC difference"}</p>
                        <p className="tabular-nums text-amber-800">
                          {formatAmount(b.amount)} {current.presentationCurrency}
                          {b.accountCode ? ` · ${b.accountCode}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
                {workspace.run.warnings.length > 0 && (
                  <ul className="space-y-1 text-xs text-muted-foreground">
                    {workspace.run.warnings.map((w, i) => (
                      <li key={i}>• {w}</li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="gap-0 overflow-hidden p-0">
        <CardHeader className="border-b">
          <CardTitle className="flex items-center gap-2 text-lg">
            <ArrowLeftRight className="size-4 text-primary" />
            All intercompany lines
          </CardTitle>
          <CardDescription>
            From trial balances — IC-flagged group accounts or any line with an IC partner. Amounts in{" "}
            {current.presentationCurrency} use FX rates when the entity currency differs.
          </CardDescription>
        </CardHeader>
        {workspace.balances.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">
            No intercompany lines yet. On a trial balance, map a line to an intercompany group account and set the IC
            partner (the other company).
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="ps-4">Entity</TableHead>
                <TableHead>Local account</TableHead>
                <TableHead>Partner</TableHead>
                <TableHead className="text-right">Debit</TableHead>
                <TableHead className="text-right">Credit</TableHead>
                <TableHead className="text-right">In {current.presentationCurrency}</TableHead>
                <TableHead>TB</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {workspace.balances.map((b) => (
                <TableRow key={b.lineId} className={b.groupIsIc && !b.partnerId ? "bg-amber-50/40" : ""}>
                  <TableCell className="ps-4">
                    <span className="font-mono text-xs">{b.entityCode}</span>
                    <span className="ms-1 text-xs text-muted-foreground">{b.currency}</span>
                  </TableCell>
                  <TableCell>
                    <div className="font-mono text-xs text-muted-foreground">{b.accountCode}</div>
                    <div className="text-sm">{b.accountName}</div>
                  </TableCell>
                  <TableCell>
                    {b.partnerCode ? (
                      <Badge variant="secondary">{b.partnerCode}</Badge>
                    ) : (
                      <span className="text-xs text-amber-700">Missing</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-sm">
                    {Number(b.debit) ? formatAmount(b.debit) : ""}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-sm">
                    {Number(b.credit) ? formatAmount(b.credit) : ""}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-sm font-medium">
                    {formatAmount(b.translated)}
                  </TableCell>
                  <TableCell>
                    <Link href={`/trial-balances/${b.tbId}`} className="text-sm text-primary hover:underline">
                      {b.tbStatus}
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </>
  );
}

function Stat({
  label,
  value,
  hint,
  warn,
}: {
  label: string;
  value: string;
  hint: string;
  warn?: boolean;
}) {
  return (
    <Card size="sm" className="px-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${warn ? "text-amber-700" : ""}`}>{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </Card>
  );
}
