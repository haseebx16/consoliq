import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { ArrowRight, Link2 } from "lucide-react";
import { db } from "@/db";
import { entities, entityAccounts, groupAccounts, trialBalanceLines, trialBalances } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { can, canBypassSoD } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/periods";
import { periodLabel } from "@/lib/format";
import { canAccessEntity, requirePage } from "@/lib/session";
import { PeriodPicker } from "@/components/period-picker";
import { LocalMapRow } from "./local-map-row";

export default async function LocalAccountsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const { period: requested } = await searchParams;
  const { periods, selected } = await resolvePeriod(current.orgId, requested);
  const canMap = can(current.role, "tb.map");

  const chart = await db
    .select({
      id: groupAccounts.id,
      code: groupAccounts.code,
      name: groupAccounts.name,
      type: groupAccounts.type,
      isIntercompany: groupAccounts.isIntercompany,
    })
    .from(groupAccounts)
    .where(eq(groupAccounts.orgId, current.orgId))
    .orderBy(asc(groupAccounts.code));

  const entityRows = await db
    .select()
    .from(entities)
    .where(and(eq(entities.orgId, current.orgId), eq(entities.active, true)))
    .orderBy(asc(entities.code));
  const allowed = new Set(entityRows.filter((e) => canAccessEntity(current, e.id)).map((e) => e.id));

  const locals = selected
    ? await db
        .select({
          id: entityAccounts.id,
          code: entityAccounts.code,
          name: entityAccounts.name,
          groupAccountId: entityAccounts.groupAccountId,
          entityId: entities.id,
          entityCode: entities.code,
          entityName: entities.name,
          tbId: trialBalances.id,
          tbStatus: trialBalances.status,
          groupCode: groupAccounts.code,
          groupName: groupAccounts.name,
        })
        .from(entityAccounts)
        .innerJoin(entities, eq(entities.id, entityAccounts.entityId))
        .innerJoin(trialBalanceLines, eq(trialBalanceLines.entityAccountId, entityAccounts.id))
        .innerJoin(trialBalances, eq(trialBalances.id, trialBalanceLines.trialBalanceId))
        .leftJoin(groupAccounts, eq(groupAccounts.id, entityAccounts.groupAccountId))
        .where(and(eq(trialBalances.periodId, selected.id), eq(entities.orgId, current.orgId)))
        .orderBy(asc(entities.code), asc(entityAccounts.code))
    : [];

  const unique = [...new Map(locals.filter((l) => allowed.has(l.entityId)).map((l) => [l.id, l])).values()];
  const unmapped = unique.filter((l) => !l.groupAccountId).length;

  return (
    <>
      <PageHeader
        eyebrow="Close"
        title="Account Mapping"
        description="Map local accounts from entity trial balances into the group chart — with % match suggestions, or create a new global account when nothing fits."
        actions={
          selected && (
            <PeriodPicker
              periods={periods.map((p) => ({ id: p.id, label: periodLabel(p), locked: p.status === "locked" }))}
              selectedId={selected.id}
            />
          )
        }
      />

      {!selected ? (
        <Card className="py-12 text-center text-sm text-muted-foreground">Open a reporting period first.</Card>
      ) : unique.length === 0 ? (
        <Card className="items-center gap-3 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
            <Link2 className="size-6" />
          </div>
          <p className="font-medium">Nothing to map yet</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Upload trial balances first — local GL accounts are created from the Excel rows, then map them here.
          </p>
          <Link href="/trial-balances" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            Go to trial balances <ArrowRight className="size-3.5" />
          </Link>
        </Card>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap gap-3">
            <Badge variant="secondary">{unique.length} local accounts</Badge>
            <Badge variant={unmapped ? "outline" : "secondary"} className={unmapped ? "border-amber-400 text-amber-700" : ""}>
              {unmapped} unmapped
            </Badge>
            <Badge variant="outline">{chart.length} group accounts</Badge>
          </div>

          <Card className="gap-0 p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-4">Entity</TableHead>
                  <TableHead>Local code</TableHead>
                  <TableHead>Local name</TableHead>
                  <TableHead className="min-w-80">Map to group account</TableHead>
                  <TableHead className="w-0" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {unique.map((row) => {
                  const editable =
                    canMap &&
                    selected.status === "open" &&
                    (row.tbStatus === "draft" ||
                      row.tbStatus === "rejected" ||
                      (row.tbStatus === "submitted" && canBypassSoD(current.role)));
                  return (
                    <TableRow key={row.id} className={!row.groupAccountId ? "bg-amber-50/50" : ""}>
                      <TableCell className="ps-4">
                        <span className="font-mono text-xs text-muted-foreground">{row.entityCode}</span>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{row.code}</TableCell>
                      <TableCell className="font-medium">{row.name}</TableCell>
                      <TableCell>
                        {row.tbId ? (
                          <LocalMapRow
                            tbId={row.tbId}
                            entityAccountId={row.id}
                            localCode={row.code}
                            localName={row.name}
                            groupAccountId={row.groupAccountId}
                            groupLabel={row.groupCode ? `${row.groupCode} · ${row.groupName}` : null}
                            accounts={chart}
                            editable={editable}
                          />
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        {row.tbId && (
                          <Link
                            href={`/trial-balances/${row.tbId}`}
                            className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
                          >
                            TB <ArrowRight className="size-3.5" />
                          </Link>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
          {!canMap && (
            <p className="mt-3 text-sm text-muted-foreground">Your role can view mappings; preparers/controllers/admins map them.</p>
          )}
        </>
      )}
    </>
  );
}
