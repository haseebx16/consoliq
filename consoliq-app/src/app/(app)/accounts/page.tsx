import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { ArrowRight, BookOpen, Link2 } from "lucide-react";
import { db } from "@/db";
import { entities, entityAccounts, groupAccounts, trialBalanceLines, trialBalances } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { periodLabel } from "@/lib/format";
import { buildGroupTree, flattenTree } from "@/lib/group";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/periods";
import { cn } from "@/lib/utils";
import { getT } from "@/i18n/get-locale";
import { canAccessEntity, requirePage } from "@/lib/session";
import { AccountDialog, AccountRowEdit, ChartToolbar } from "./account-dialogs";
import { LinkedAccountsButton, type LinkedLocal } from "./linked-accounts-dialog";
import { MappingRowControls } from "./mapping-status";

const RATE_LABELS = { closing: "Closing", average: "Average", historical: "Historical" };

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("reports.view");
  const { t } = await getT();
  const params = await searchParams;
  const view = params.view === "group" ? "group" : "mapping";
  const { period: requested } = params;
  const { periods, selected } = await resolvePeriod(current.orgId, requested);

  const canManage = can(current.role, "accounts.manage");
  const canMap = can(current.role, "tb.map");

  const [groupRows, entityRows] = await Promise.all([
    db.select().from(groupAccounts).where(eq(groupAccounts.orgId, current.orgId)).orderBy(asc(groupAccounts.code)),
    db
      .select()
      .from(entities)
      .where(and(eq(entities.orgId, current.orgId), eq(entities.active, true)))
      .orderBy(asc(entities.code)),
  ]);

  const chart = groupRows.map((a) => ({
    id: a.id,
    code: a.code,
    name: a.name,
    type: a.type,
    isIntercompany: a.isIntercompany,
  }));
  const takenTags = groupRows.flatMap((a) => (a.systemTag ? [{ tag: a.systemTag, id: a.id }] : []));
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
        })
        .from(entityAccounts)
        .innerJoin(entities, eq(entities.id, entityAccounts.entityId))
        .innerJoin(trialBalanceLines, eq(trialBalanceLines.entityAccountId, entityAccounts.id))
        .innerJoin(trialBalances, eq(trialBalances.id, trialBalanceLines.trialBalanceId))
        .where(and(eq(trialBalances.periodId, selected.id), eq(entities.orgId, current.orgId)))
        .orderBy(asc(entities.code), asc(entityAccounts.code))
    : [];

  const uniqueAll = [...new Map(locals.filter((l) => allowed.has(l.entityId)).map((l) => [l.id, l])).values()];
  const visibleEntities = flattenTree(buildGroupTree(entityRows.filter((e) => allowed.has(e.id))));
  const entityParam = typeof params.entity === "string" ? params.entity : "all";
  const activeEntityId =
    entityParam !== "all" && visibleEntities.some((e) => e.id === entityParam) ? entityParam : "all";
  const unique = activeEntityId === "all" ? uniqueAll : uniqueAll.filter((l) => l.entityId === activeEntityId);
  const unmapped = unique.filter((l) => !l.groupAccountId).length;

  const linkedByGroup = new Map<string, LinkedLocal[]>();
  for (const l of uniqueAll) {
    if (!l.groupAccountId) continue;
    const list = linkedByGroup.get(l.groupAccountId) ?? [];
    list.push({
      entityCode: l.entityCode,
      entityName: l.entityName,
      code: l.code,
      name: l.name,
    });
    linkedByGroup.set(l.groupAccountId, list);
  }

  const periodQuery = selected ? `period=${selected.id}` : "";
  const entityQuery = activeEntityId !== "all" ? `entity=${activeEntityId}` : "";
  const qs = [periodQuery, entityQuery].filter(Boolean).join("&");
  const mappingHref = `/accounts${qs ? `?${qs}` : ""}`;
  const groupHref = `/accounts?view=group${periodQuery ? `&${periodQuery}` : ""}`;
  const entityTabHref = (entityId: string) => {
    const parts = [periodQuery, entityId === "all" ? "" : `entity=${entityId}`].filter(Boolean);
    return `/accounts${parts.length ? `?${parts.join("&")}` : ""}`;
  };

  return (
    <>
      <PageHeader
        eyebrow={t("pages.setupEyebrow")}
        title={t("pages.accountsTitle")}
        description={t("pages.accountsDesc")}
        actions={
          <>
            {selected && (
              <PeriodPicker
                periods={periods.map((p) => ({ id: p.id, label: periodLabel(p), locked: p.status === "locked" }))}
                selectedId={selected.id}
              />
            )}
            {canManage && <ChartToolbar empty={groupRows.length === 0} takenTags={takenTags} />}
          </>
        }
      />

      <div className="mb-6 flex gap-1 rounded-lg bg-muted p-1 w-fit">
        <Link
          href={mappingHref}
          className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
            view === "mapping" ? "bg-background font-medium shadow-xs" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Account mapping
        </Link>
        <Link
          href={groupHref}
          className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
            view === "group" ? "bg-background font-medium shadow-xs" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Group accounts
        </Link>
      </div>

      {view === "mapping" ? (
        !selected ? (
          <Card className="py-12 text-center text-sm text-muted-foreground">Open a reporting period first.</Card>
        ) : (
          <>
            {visibleEntities.length > 0 && (
              <div className="mb-6 overflow-x-auto pb-1">
                <div className="inline-flex min-w-full gap-1 rounded-lg border bg-muted/40 p-1 sm:min-w-0">
                  <Link
                    href={entityTabHref("all")}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                      activeEntityId === "all"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:bg-background/60 hover:text-foreground",
                    )}
                  >
                    All
                    <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                      {uniqueAll.length}
                    </Badge>
                  </Link>
                  {visibleEntities.map((e) => {
                    const count = uniqueAll.filter((l) => l.entityId === e.id).length;
                    const gap = uniqueAll.filter((l) => l.entityId === e.id && !l.groupAccountId).length;
                    return (
                      <Link
                        key={e.id}
                        href={entityTabHref(e.id)}
                        title={e.name}
                        className={cn(
                          "inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                          activeEntityId === e.id
                            ? "bg-background text-foreground shadow-xs"
                            : "text-muted-foreground hover:bg-background/60 hover:text-foreground",
                        )}
                      >
                        <span className="font-mono text-xs">{e.code}</span>
                        {gap > 0 ? (
                          <Badge variant="outline" className="h-5 border-amber-400 px-1.5 text-[10px] text-amber-700">
                            {gap}
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                            {count}
                          </Badge>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            {uniqueAll.length === 0 ? (
              <Card className="items-center gap-3 py-16 text-center">
                <div className="flex size-12 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
                  <Link2 className="size-6" />
                </div>
                <p className="font-medium">Nothing to map yet</p>
                <p className="max-w-md text-sm text-muted-foreground">
                  Upload trial balances first — local codes and accounts come from those Excel rows.
                </p>
                <Link
                  href="/data-pipeline"
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                >
                  Go to Data pipeline <ArrowRight className="size-3.5" />
                </Link>
              </Card>
            ) : unique.length === 0 ? (
              <Card className="py-12 text-center text-sm text-muted-foreground">
                No local accounts for this entity in the selected period.
              </Card>
            ) : (
              <>
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{unique.length} local accounts</Badge>
                  <Badge
                    variant={unmapped ? "outline" : "secondary"}
                    className={unmapped ? "border-amber-400 text-amber-700" : ""}
                  >
                    {unmapped} unmapped
                  </Badge>
                  <Badge variant="outline">{groupRows.length} group accounts</Badge>
                </div>
                <Card className="gap-0 overflow-hidden p-0">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40">
                        {activeEntityId === "all" && (
                          <TableHead className="ps-4 uppercase tracking-wide text-xs">Entity</TableHead>
                        )}
                        <TableHead className={cn("uppercase tracking-wide text-xs", activeEntityId !== "all" && "ps-4")}>
                          Local code
                        </TableHead>
                        <TableHead className="uppercase tracking-wide text-xs">Local account</TableHead>
                        <TableHead className="uppercase tracking-wide text-xs">Group account</TableHead>
                        <TableHead className="uppercase tracking-wide text-xs">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {unique.map((row) => {
                        const editable = canMap && selected.status === "open";
                        return (
                          <TableRow key={row.id} className={!row.groupAccountId ? "bg-amber-50/40" : ""}>
                            {activeEntityId === "all" && (
                              <TableCell className="ps-4 font-medium">{row.entityCode}</TableCell>
                            )}
                            <TableCell className={cn("font-mono text-xs", activeEntityId !== "all" && "ps-4")}>
                              {row.code}
                            </TableCell>
                            <TableCell>{row.name}</TableCell>
                            {row.tbId ? (
                              <MappingRowControls
                                tbId={row.tbId}
                                entityAccountId={row.id}
                                localCode={row.code}
                                localName={row.name}
                                groupAccountId={row.groupAccountId}
                                accounts={chart}
                                editable={editable}
                              />
                            ) : (
                              <>
                                <TableCell>—</TableCell>
                                <TableCell>
                                  <Badge variant="outline">Unmapped</Badge>
                                </TableCell>
                              </>
                            )}
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </Card>
              </>
            )}
          </>
        )
      ) : groupRows.length === 0 ? (
        <Card className="items-center gap-3 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
            <BookOpen className="size-6" />
          </div>
          <p className="font-medium">No group accounts yet</p>
          <p className="max-w-md text-sm text-muted-foreground">
            {canManage
              ? "Load the IFRS starter chart, import Excel, or add accounts — then map local TB accounts to them."
              : "An administrator needs to set up the group chart first."}
          </p>
          {canManage && <AccountDialog takenTags={takenTags} />}
        </Card>
      ) : (
        <Card className="gap-0 overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="ps-4 uppercase tracking-wide text-xs">Code</TableHead>
                <TableHead className="uppercase tracking-wide text-xs">Group account</TableHead>
                <TableHead className="uppercase tracking-wide text-xs">FX rate</TableHead>
                <TableHead className="uppercase tracking-wide text-xs">Status</TableHead>
                <TableHead className="uppercase tracking-wide text-xs">Linked locals</TableHead>
                {canManage && <TableHead className="w-0" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {groupRows.map((a) => {
                const linked = linkedByGroup.get(a.id) ?? [];
                const n = linked.length;
                return (
                  <TableRow key={a.id}>
                    <TableCell className="ps-4 font-mono text-xs">{a.code}</TableCell>
                    <TableCell className="font-medium">{a.name}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{RATE_LABELS[a.rateType]}</Badge>
                    </TableCell>
                    <TableCell>
                      {n > 0 ? (
                        <Badge className="bg-primary text-primary-foreground hover:bg-primary">Mapped</Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground">
                          Unused
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <LinkedAccountsButton
                        groupCode={a.code}
                        groupName={a.name}
                        count={n}
                        locals={linked}
                      />
                    </TableCell>
                    {canManage && (
                      <TableCell>
                        <AccountRowEdit
                          takenTags={takenTags}
                          account={{
                            id: a.id,
                            code: a.code,
                            name: a.name,
                            type: a.type,
                            category: a.category,
                            rateType: a.rateType,
                            isIntercompany: a.isIntercompany,
                            systemTag: a.systemTag,
                          }}
                        />
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}
