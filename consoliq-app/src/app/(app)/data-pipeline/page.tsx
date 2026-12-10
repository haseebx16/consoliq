import Link from "next/link";
import {
  ArrowRight,
  Check,
  Download,
  FileSpreadsheet,
  Plug,
  Radio,
  Upload,
} from "lucide-react";
import { UploadDialog } from "@/app/(app)/trial-balances/upload-dialog";
import { UploadEntryButton } from "@/app/(app)/trial-balances/upload-entry";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { getDataPipeline, type IngestMethod, type PipelineEntity } from "@/lib/data-pipeline";
import { formatAmount, formatDateTime, periodLabel } from "@/lib/format";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/periods";
import { requirePage } from "@/lib/session";
import { PushPlayground } from "./push-playground";

function methodBadge(method: IngestMethod) {
  if (method === "push") return <Badge className="bg-sky-600/90 hover:bg-sky-600/90">Push</Badge>;
  if (method === "file") return <Badge className="bg-emerald-700/90 hover:bg-emerald-700/90">File</Badge>;
  return <Badge variant="secondary">Awaiting</Badge>;
}

function statusLabel(status: string | null) {
  if (!status) return "Not loaded";
  if (status === "approved") return "Approved";
  if (status === "submitted") return "Submitted";
  if (status === "rejected") return "Rejected";
  return "Draft";
}

export default async function DataPipelinePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const params = await searchParams;
  const { periods, selected } = await resolvePeriod(current.orgId, params.period);
  const focusParam = typeof params.entity === "string" ? params.entity : null;
  const ccy = current.presentationCurrency;
  const canUpload = can(current.role, "tb.upload");

  if (!selected) {
    return (
      <>
        <PageHeader
          eyebrow="Setup & data"
          title="Data pipeline"
          description="How trial balances land in ConsoliQ — file upload and API push into one common store."
        />
        <NoPeriod />
      </>
    );
  }

  const periodOpen = selected.status === "open";
  const data = await getDataPipeline(current.orgId, selected, ccy, focusParam);
  const focus = data.focus;
  const canUploadNow = canUpload && periodOpen;
  const periodYm = `${selected.year}-${String(selected.month).padStart(2, "0")}`;
  const sampleEntity = data.entities[0]?.code ?? "HOLD";
  const loadedCount = data.entities.filter((e) => e.tbId).length;

  return (
    <>
      <PageHeader
        eyebrow="Setup & data"
        title="Data pipeline"
        description="Ingest from file or API, validate and map local accounts, then load into the common trial-balance store for close."
        actions={
          <>
            <a
              href="/api/templates/trial-balance"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-2.5 text-sm font-medium hover:bg-muted"
            >
              <Download className="size-4" />
              Template
            </a>
            <PeriodPicker
              periods={periods.map((p) => ({
                id: p.id,
                label: periodLabel(p),
                locked: p.status === "locked",
              }))}
              selectedId={selected.id}
            />
            {canUploadNow && (
              <UploadEntryButton
                periodId={selected.id}
                periodLabel={periodLabel(selected)}
                entities={data.entities.map((e) => ({
                  id: e.id,
                  code: e.code,
                  name: e.name,
                  status: (e.status as "draft" | "submitted" | "approved" | "rejected") ?? "none",
                }))}
              />
            )}
          </>
        }
      />

      {/* 1. Three ways */}
      <section className="mb-8">
        <h2 className="mb-1 text-lg font-semibold tracking-tight">Three ways data comes in</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          ConsoliQ accepts the same trial-balance shape from every path. Pull connectors are not enabled on this
          instance — use file upload or the push API.
        </p>
        <div className="grid gap-4 md:grid-cols-3">
          <MethodCard
            icon={Radio}
            title="Pull (API)"
            body="Scheduled ERP connectors are not configured here. Use push or file until a connector is provisioned."
            status="Not available"
            muted
          />
          <MethodCard
            icon={Plug}
            title="Push (API)"
            body="Middleware or ERP posts JSON lines to POST /api/v1/trial-balances with a Bearer token (scope tb.write)."
            status={
              data.pushTokensActive
                ? `${data.pushTokensActive} active tb.write token${data.pushTokensActive === 1 ? "" : "s"}`
                : "No tb.write tokens yet"
            }
          />
          <MethodCard
            icon={FileSpreadsheet}
            title="File (upload)"
            body="Manual CSV/Excel upload with the ConsoliQ template. Replaces the entity×period trial balance when editable."
            status="Always available"
          />
        </div>
      </section>

      {/* 2. Connected sources */}
      <section className="mb-8">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Connected sources</h2>
            <p className="text-sm text-muted-foreground">
              One row per entity for {periodLabel(selected)} — method comes from the latest load
            </p>
          </div>
          <Badge variant="secondary">
            {loadedCount} / {data.entities.length} loaded
          </Badge>
        </div>
        <Card className="gap-0 p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-4">Entity</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Method</TableHead>
                <TableHead>Details</TableHead>
                <TableHead>Schedule</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.entities.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                    No entities yet.{" "}
                    <Link href="/entities" className="text-primary hover:underline">
                      Set up group structure
                    </Link>
                  </TableCell>
                </TableRow>
              )}
              {data.entities.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="ps-4">
                    <div style={{ paddingInlineStart: `${e.depth * 12}px` }}>
                      <span className="font-mono text-xs text-muted-foreground">{e.code}</span>
                      <div className="font-medium">{e.name}</div>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">{e.sourceLabel}</TableCell>
                  <TableCell>{methodBadge(e.source)}</TableCell>
                  <TableCell className="max-w-48 truncate text-sm text-muted-foreground">
                    {e.source === "push"
                      ? "JSON intake · /api/v1/trial-balances"
                      : e.source === "file"
                        ? "Trial balance workbook"
                        : "Waiting for first load"}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {e.source === "push" ? "On demand from middleware" : "Manual once per close"}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      {e.loadLabel && (
                        <span className="font-mono text-xs text-muted-foreground">{e.loadLabel}</span>
                      )}
                      <Badge variant={e.tbId ? "default" : "secondary"}>{statusLabel(e.status)}</Badge>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {canUploadNow && (!e.tbId || e.status === "draft" || e.status === "rejected") && (
                        <UploadDialog
                          entityId={e.id}
                          entityLabel={`${e.code} — ${e.name}`}
                          periodId={selected.id}
                          periodLabel={periodLabel(selected)}
                          replacing={Boolean(e.tbId)}
                          triggerLabel={e.tbId ? "Re-upload" : "Upload CSV"}
                        />
                      )}
                      <Link
                        href={`/data-pipeline?period=${selected.id}&entity=${e.code}`}
                        className="inline-flex h-7 items-center rounded-md px-2 text-sm font-medium text-primary hover:bg-muted"
                      >
                        Pipeline
                      </Link>
                      {e.tbId && (
                        <Link
                          href={`/trial-balances/${e.tbId}`}
                          className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-sm font-medium text-primary hover:bg-muted"
                        >
                          Open <ArrowRight className="size-3.5" />
                        </Link>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </section>

      {/* 3. The pipeline */}
      <section className="mb-8">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">The pipeline</h2>
            <p className="text-sm text-muted-foreground">
              Extract → land → validate → map → normalize → load into the consolidation store
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            Store: <span className="font-medium text-foreground">{data.accountsInStore}</span> account lines loaded
            for this period
          </p>
        </div>
        <Card className="mb-4">
          <CardContent className="space-y-4 pt-6">
            {data.entities.map((e) => (
              <PipelineRow key={e.id} entity={e} active={focus?.id === e.id} periodId={selected.id} />
            ))}
            {!data.entities.length && (
              <p className="py-8 text-center text-sm text-muted-foreground">No entities to show.</p>
            )}
          </CardContent>
        </Card>

        {focus && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                {focus.name}: what happened
              </CardTitle>
              <CardDescription>
                {focus.loadLabel ? `${focus.loadLabel} · ` : ""}
                {focus.sourceLabel}
                {focus.updatedAt ? ` · ${formatDateTime(focus.updatedAt)}` : ""}
                {focus.uploaderName ? ` · ${focus.uploaderName}` : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <MiniStat label="Received" value={String(focus.lines)} />
                <MiniStat label="Formatted" value={String(focus.lines)} />
                <MiniStat label="Validation" value={focus.balanced ? "Passed" : focus.lines ? "Imbalance" : "—"} />
                <MiniStat label="Mapped accounts" value={String(focus.mapped)} />
                <MiniStat label="Exceptions" value={String(focus.unmapped)} warn={focus.unmapped > 0} />
                <MiniStat label="Status" value={statusLabel(focus.status)} />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-sm font-medium">What the source sent</p>
                  <pre className="max-h-64 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed">
                    {focus.source === "push"
                      ? JSON.stringify(
                          {
                            entityCode: focus.code,
                            period: periodYm,
                            lines: data.focusLines.slice(0, 8).map((l) => ({
                              code: l.code,
                              name: l.name,
                              debit: Number(l.debit),
                              credit: Number(l.credit),
                            })),
                            _note: data.focusLines.length > 8 ? `+${data.focusLines.length - 8} more` : undefined,
                          },
                          null,
                          2,
                        )
                      : focus.fileName
                        ? `File: ${focus.fileName}\nEntity: ${focus.code}\nPeriod: ${periodLabel(selected)}\nLines: ${focus.lines}\nDebits: ${formatAmount(focus.totalDebit)}\nCredits: ${formatAmount(focus.totalCredit)}`
                        : "No payload yet for this entity."}
                  </pre>
                </div>
                <div>
                  <p className="mb-2 text-sm font-medium">After extraction: common lines</p>
                  <div className="max-h-64 overflow-auto rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="ps-3">Account</TableHead>
                          <TableHead className="text-right">Debit</TableHead>
                          <TableHead className="pe-3 text-right">Credit</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.focusLines.length === 0 && (
                          <TableRow>
                            <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                              No lines loaded
                            </TableCell>
                          </TableRow>
                        )}
                        {data.focusLines.map((l) => (
                          <TableRow key={l.code}>
                            <TableCell className="ps-3">
                              <span className="font-mono text-xs">{l.code}</span>
                              <div className="text-xs text-muted-foreground">{l.name}</div>
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-sm">
                              {formatAmount(l.debit)}
                            </TableCell>
                            <TableCell className="pe-3 text-right tabular-nums text-sm">
                              {formatAmount(l.credit)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </div>
              {focus.tbId && (
                <Link
                  href={`/trial-balances/${focus.tbId}`}
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                >
                  Open full trial balance <ArrowRight className="size-3.5" />
                </Link>
              )}
            </CardContent>
          </Card>
        )}
      </section>

      {/* 4. Push API playground */}
      <section className="mb-8">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Push API playground</CardTitle>
            <CardDescription>
              Live POST to the same endpoint ERP middleware uses. Creates or replaces a draft TB for an open
              period. Manage tokens under{" "}
              <Link href="/integrations" className="text-primary hover:underline">
                Integrations &amp; API
              </Link>
              .
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PushPlayground entityCode={sampleEntity} periodYm={periodYm} canSend={canUploadNow} />
          </CardContent>
        </Card>
      </section>

      {/* 5. Common TB */}
      <section className="mb-8">
        <div className="mb-3">
          <h2 className="text-lg font-semibold tracking-tight">One place: the common trial balance</h2>
          <p className="text-sm text-muted-foreground">
            Normalized lines from every source for {periodLabel(selected)} (first 500). Group amount uses closing FX
            when a rate exists.
          </p>
        </div>
        <Card className="gap-0 p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-4">Load</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Period</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Account</TableHead>
                <TableHead className="text-right">Local</TableHead>
                <TableHead>Ccy</TableHead>
                <TableHead className="text-right pe-4">{ccy}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.commonRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-12 text-center text-muted-foreground">
                    No trial-balance lines for this period yet. Upload a file or send a push request.
                  </TableCell>
                </TableRow>
              )}
              {data.commonRows.map((r, i) => (
                <TableRow key={`${r.tbId}-${r.accountCode}-${i}`}>
                  <TableCell className="ps-4 font-mono text-xs">{r.loadLabel}</TableCell>
                  <TableCell className="font-mono text-xs">{r.entityCode}</TableCell>
                  <TableCell className="text-sm">{r.periodLabel}</TableCell>
                  <TableCell>{methodBadge(r.source)}</TableCell>
                  <TableCell>
                    <span className="font-mono text-xs">{r.accountCode}</span>
                    <div className="max-w-40 truncate text-xs text-muted-foreground">{r.accountName}</div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-sm">{formatAmount(r.localAmount)}</TableCell>
                  <TableCell className="tabular-nums text-sm">{r.currency}</TableCell>
                  <TableCell className="pe-4 text-right tabular-nums text-sm">
                    {r.groupAmount != null ? formatAmount(r.groupAmount) : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </section>

      {/* 6. Load history */}
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Load history</h2>
            <p className="text-sm text-muted-foreground">From the audit trail — every successful TB ingest</p>
          </div>
          {can(current.role, "audit.view") && (
            <Link href="/audit" className="text-sm font-medium text-primary hover:underline">
              Full audit log
            </Link>
          )}
        </div>
        <Card className="gap-0 p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-4">Load</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Method</TableHead>
                <TableHead className="text-right">Records</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="pe-4">When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.history.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                    No uploads recorded yet.
                  </TableCell>
                </TableRow>
              )}
              {data.history.map((h) => (
                <TableRow key={h.id}>
                  <TableCell className="ps-4 font-mono text-xs">{h.loadLabel}</TableCell>
                  <TableCell className="font-mono text-xs">{h.entityCode}</TableCell>
                  <TableCell>{methodBadge(h.method)}</TableCell>
                  <TableCell className="text-right tabular-nums">{h.records ?? "—"}</TableCell>
                  <TableCell>
                    <Badge>{h.status}</Badge>
                  </TableCell>
                  <TableCell className="pe-4 text-sm text-muted-foreground">
                    <div>{formatDateTime(h.at)}</div>
                    {h.userEmail && <div className="text-xs">{h.userEmail}</div>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </section>
    </>
  );
}

function MethodCard({
  icon: Icon,
  title,
  body,
  status,
  muted,
}: {
  icon: typeof Upload;
  title: string;
  body: string;
  status: string;
  muted?: boolean;
}) {
  return (
    <Card className={cn(muted && "opacity-80")}>
      <CardHeader className="pb-2">
        <div className="mb-2 flex size-9 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
          <Icon className="size-4" />
        </div>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{body}</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-xs font-medium text-muted-foreground">{status}</p>
      </CardContent>
    </Card>
  );
}

function MiniStat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-lg border bg-muted/20 px-3 py-2">
      <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className={cn("mt-0.5 text-sm font-semibold tabular-nums", warn && "text-amber-700 dark:text-amber-400")}>
        {value}
      </p>
    </div>
  );
}

function PipelineRow({
  entity,
  active,
  periodId,
}: {
  entity: PipelineEntity;
  active: boolean;
  periodId: string;
}) {
  return (
    <Link
      href={`/data-pipeline?period=${periodId}&entity=${entity.code}`}
      className={cn(
        "block rounded-xl border px-3 py-3 transition-colors hover:border-primary/40",
        active && "border-primary/50 bg-primary/5",
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground">{entity.code}</span>
          <span className="text-sm font-medium">{entity.name}</span>
        </div>
        {methodBadge(entity.source)}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {entity.stages.map((s, i) => (
          <div key={s.key} className="flex items-center gap-1.5">
            {i > 0 && <span className="text-muted-foreground/50">→</span>}
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium",
                s.done
                  ? "bg-emerald-600/15 text-emerald-800 dark:text-emerald-300"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {s.done && <Check className="size-3" />}
              {s.label}
            </span>
          </div>
        ))}
      </div>
    </Link>
  );
}
