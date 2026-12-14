import Link from "next/link";
import { ArrowRight, Check, Download } from "lucide-react";
import { UploadDialog } from "@/app/(app)/trial-balances/upload-dialog";
import { UploadEntryButton } from "@/app/(app)/trial-balances/upload-entry";
import { NoPeriod } from "@/components/no-period";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { getDataPipeline, type IngestMethod, type PipelineEntity } from "@/lib/data-pipeline";
import { formatDateTime, periodLabel } from "@/lib/format";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/periods";
import { getT } from "@/i18n/get-locale";
import { requirePage } from "@/lib/session";

function methodBadge(method: IngestMethod) {
  if (method === "push") return <Badge className="bg-sky-600/90 hover:bg-sky-600/90">Push</Badge>;
  if (method === "file") return <Badge className="bg-primary hover:bg-primary">File</Badge>;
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
  const { t } = await getT();
  const params = await searchParams;
  const { periods, selected } = await resolvePeriod(current.orgId, params.period);
  const canUpload = can(current.role, "tb.upload");

  if (!selected) {
    return (
      <>
        <PageHeader
          eyebrow={t("nav.setup")}
          title={t("pages.pipelineTitle")}
          description={t("pages.pipelineDesc")}
        />
        <NoPeriod />
      </>
    );
  }

  const periodOpen = selected.status === "open";
  const data = await getDataPipeline(current.orgId, selected);
  const canUploadNow = canUpload && periodOpen;
  const loadedCount = data.entities.filter((e) => e.tbId).length;
  const unmappedTotal = data.entities.reduce((s, e) => s + e.unmapped, 0);
  const entitiesWithGaps = data.entities.filter((e) => e.unmapped > 0);

  return (
    <>
      <PageHeader
        eyebrow={t("nav.setup")}
        title={t("pages.pipelineTitle")}
        description={t("pages.pipelineDesc")}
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

      {unmappedTotal > 0 && (
        <Card className="mb-6 border-amber-300 bg-amber-50/80 dark:border-amber-800 dark:bg-amber-950/30">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div>
              <p className="font-medium text-amber-950 dark:text-amber-100">
                {unmappedTotal} local account{unmappedTotal === 1 ? "" : "s"} could not be auto-mapped
              </p>
              <p className="text-sm text-amber-900/80 dark:text-amber-200/80">
                {entitiesWithGaps.map((e) => `${e.code} (${e.unmapped})`).join(" · ")}. Fix them in Account
                mapping before consolidating.
              </p>
            </div>
            <Link
              href={`/accounts?period=${selected.id}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-900 px-3 text-sm font-medium text-amber-50 hover:bg-amber-800 dark:bg-amber-200 dark:text-amber-950 dark:hover:bg-amber-100"
            >
              Open Account mapping <ArrowRight className="size-3.5" />
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Connected sources */}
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
                <TableHead>Mapping</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.entities.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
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
                    {!e.tbId ? (
                      <span className="text-sm text-muted-foreground">—</span>
                    ) : e.unmapped > 0 ? (
                      <Badge variant="outline" className="border-amber-400 text-amber-800 dark:text-amber-300">
                        {e.unmapped} unmapped
                      </Badge>
                    ) : (
                      <Badge variant="secondary">{e.mapped} mapped</Badge>
                    )}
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
                    <div className="flex h-8 items-center justify-end gap-1.5 whitespace-nowrap">
                      {canUploadNow && (!e.tbId || e.status === "draft" || e.status === "rejected") && (
                        <UploadDialog
                          entityId={e.id}
                          entityLabel={`${e.code} — ${e.name}`}
                          periodId={selected.id}
                          periodLabel={periodLabel(selected)}
                          replacing={Boolean(e.tbId)}
                          triggerLabel={e.tbId ? "Re-upload" : "Upload CSV"}
                          triggerSize="sm"
                          triggerVariant="outline"
                        />
                      )}
                      {e.tbId && (
                        <Link
                          href={`/trial-balances?period=${selected.id}&entity=${e.id}`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-transparent px-2.5 text-sm font-medium text-primary hover:bg-muted"
                        >
                          {canUploadNow && (e.status === "draft" || e.status === "rejected")
                            ? "Edit"
                            : "Open"}{" "}
                          <ArrowRight className="size-3.5" />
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
              <PipelineRow key={e.id} entity={e} />
            ))}
            {!data.entities.length && (
              <p className="py-8 text-center text-sm text-muted-foreground">No entities to show.</p>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Load history */}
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

function PipelineRow({ entity }: { entity: PipelineEntity }) {
  return (
    <div className="rounded-xl border px-3 py-3">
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
                  ? "bg-primary/15 text-primary dark:text-primary"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {s.done && <Check className="size-3" />}
              {s.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
