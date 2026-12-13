import Link from "next/link";
import { ArrowRight, AlertTriangle } from "lucide-react";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatAmount, formatDateTime, periodLabel } from "@/lib/format";
import { getIntercompanyWorkspace } from "@/lib/intercompany";
import { resolvePeriod } from "@/lib/periods";
import { getT } from "@/i18n/get-locale";
import { requirePage } from "@/lib/session";

export default async function IntercompanyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const { t } = await getT();
  const { period: requested } = await searchParams;
  const { periods, selected } = await resolvePeriod(current.orgId, requested);

  if (!selected) {
    return (
      <>
        <PageHeader
          eyebrow={t("pages.closeEyebrow")}
          title={t("pages.icTitle")}
          description={t("pages.icDesc")}
        />
        <NoPeriod />
      </>
    );
  }

  const workspace = await getIntercompanyWorkspace(current.orgId, selected.id, current.presentationCurrency);
  const breaks = workspace.pairs.filter((p) => !p.matched);
  const matched = workspace.pairs.filter((p) => p.matched);
  const ccy = current.presentationCurrency;

  return (
    <>
      <PageHeader
        eyebrow={t("pages.closeEyebrow")}
        title={t("pages.icTitle")}
        description={t("pages.icDesc")}
        actions={
          <PeriodPicker
            periods={periods.map((p) => ({ id: p.id, label: periodLabel(p), locked: p.status === "locked" }))}
            selectedId={selected.id}
          />
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="IC lines tagged" value={String(workspace.balances.length)} hint={periodLabel(selected)} />
        <Stat label="Pairs matched" value={String(matched.length)} hint="Sides cancel ±0.01" />
        <Stat
          label="Breaks"
          value={String(breaks.length)}
          hint={breaks.length ? "Sides don’t cancel" : "All clear"}
          warn={breaks.length > 0}
        />
        <Stat
          label="Missing partner"
          value={String(workspace.missingPartner.length)}
          hint="IC account, no counterparty"
          warn={workspace.missingPartner.length > 0}
        />
      </div>

      {workspace.missingPartner.length > 0 && (
        <Card className="mb-6 gap-0 py-0">
          <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-3">
            <AlertTriangle className="size-4 text-amber-700" />
            <div>
              <p className="text-sm font-medium text-amber-900">Needs an IC partner</p>
              <p className="text-xs text-amber-800/80">Open the TB and set the partner entity on these lines.</p>
            </div>
          </div>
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
                  <TableCell className="text-sm">{b.groupCode ? `${b.groupCode} · ${b.groupName}` : "—"}</TableCell>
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

      <div className="mb-6 grid items-start gap-6 lg:grid-cols-2">
        <Card className="gap-0 py-0">
          <div className="border-b px-4 py-3">
            <h2 className="font-heading text-base font-medium">Pair matching</h2>
            <p className="text-sm text-muted-foreground">
              Side A + Side B should be ~0 ({ccy})
            </p>
          </div>
          {workspace.pairs.length === 0 ? (
            <div className="flex min-h-36 items-center justify-center px-4 py-8 text-center text-sm text-muted-foreground">
              No partner-tagged IC lines yet. Tag partners on trial balances first.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-4">Pair</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Side A</TableHead>
                  <TableHead className="text-right">Side B</TableHead>
                  <TableHead className="text-right">Diff</TableHead>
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
                      {p.kind === "profit_and_loss" ? "P&L" : "BS"}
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
                        <Badge className="bg-primary text-primary-foreground hover:bg-primary">Matched</Badge>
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

        <Card className="gap-0 py-0">
          <div className="flex items-start justify-between gap-3 border-b px-4 py-3">
            <div>
              <h2 className="font-heading text-base font-medium">Latest consolidation</h2>
              <p className="text-sm text-muted-foreground">
                {workspace.run
                  ? `${formatDateTime(workspace.run.createdAt)}${workspace.run.preview ? " · preview" : ""}`
                  : "No run for this period yet"}
              </p>
            </div>
            <Link
              href="/consolidation"
              className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Consolidate <ArrowRight className="size-3.5" />
            </Link>
          </div>
          <div className="space-y-4 px-4 py-4">
            {!workspace.run ? (
              <div className="flex min-h-28 items-center justify-center text-center text-sm text-muted-foreground">
                Run consolidation to post eliminations and surface remaining breaks.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-muted/60 px-3 py-3">
                    <p className="text-xs text-muted-foreground">Eliminations posted</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums">{workspace.run.eliminations}</p>
                  </div>
                  <div className="rounded-lg bg-muted/60 px-3 py-3">
                    <p className="text-xs text-muted-foreground">Breaks to suspense</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums">{workspace.run.breaks.length}</p>
                  </div>
                </div>
                {workspace.run.breaks.length > 0 && (
                  <ul className="space-y-2 text-sm">
                    {workspace.run.breaks.map((b, i) => (
                      <li key={i} className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
                        <p className="font-medium text-amber-900">{b.note ?? "IC difference"}</p>
                        <p className="tabular-nums text-amber-800">
                          {formatAmount(b.amount)} {ccy}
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
          </div>
        </Card>
      </div>

      <Card className="gap-0 py-0">
        <div className="border-b px-4 py-3">
          <h2 className="font-heading text-base font-medium">All intercompany lines</h2>
          <p className="text-sm text-muted-foreground">
            From trial balances · translated to {ccy} when needed
          </p>
        </div>
        {workspace.balances.length === 0 ? (
          <div className="flex min-h-40 items-center justify-center px-4 py-10 text-center text-sm text-muted-foreground">
            No intercompany lines yet. Map a TB line to an IC group account and set the partner.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-4">Entity</TableHead>
                <TableHead>Local account</TableHead>
                <TableHead>Partner</TableHead>
                <TableHead className="text-right">Debit</TableHead>
                <TableHead className="text-right">Credit</TableHead>
                <TableHead className="text-right">In {ccy}</TableHead>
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
