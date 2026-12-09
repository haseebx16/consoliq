import { eq } from "drizzle-orm";
import { db } from "@/db";
import { entities } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { buildGroupTree, flattenTree } from "@/lib/group";
import { formatPct } from "@/lib/format";
import { can } from "@/lib/permissions";
import { canAccessEntity, requirePage } from "@/lib/session";
import { EntityActions, EntityDialog, OrgSettingsDialog, type EntityOption } from "./entity-dialog";

const METHOD_LABELS = { full: "Full", proportional: "Proportional", equity: "Equity" } as const;

export default async function EntitiesPage() {
  const current = await requirePage();
  const canManage = can(current.role, "structure.manage");

  const rows = await db.select().from(entities).where(eq(entities.orgId, current.orgId));
  const flat = flattenTree(buildGroupTree(rows));
  const options: EntityOption[] = flat.map((e) => ({ id: e.id, code: e.code, name: e.name, depth: e.depth }));
  const visible = flat.filter((e) => canAccessEntity(current, e.id));

  return (
    <>
      <PageHeader
        eyebrow="Setup"
        title="Group structure"
        description="Edit the consolidation group, parent company, intermediate holdings, and subsidiaries — ownership and consolidation method for each."
        actions={
          canManage && (
            <>
              <OrgSettingsDialog orgName={current.orgName} presentationCurrency={current.presentationCurrency} />
              <EntityDialog entities={options} hasRoot={rows.some((r) => r.parentId === null)} />
            </>
          )
        }
      />

      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Entity</TableHead>
              <TableHead>Country</TableHead>
              <TableHead>Currency</TableHead>
              <TableHead className="text-right">Direct %</TableHead>
              <TableHead className="text-right">Effective %</TableHead>
              <TableHead className="text-right">Minority %</TableHead>
              <TableHead>Method</TableHead>
              <TableHead>Status</TableHead>
              {canManage && <TableHead className="w-0" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
                  {canManage
                    ? "No entities yet. Start by adding the group parent company."
                    : "No entities are visible to you yet."}
                </TableCell>
              </TableRow>
            )}
            {visible.map((e) => (
              <TableRow key={e.id} className={e.active ? "" : "opacity-50"}>
                <TableCell>
                  <div className="flex items-center gap-2" style={{ paddingInlineStart: `${e.depth * 1.5}rem` }}>
                    {e.depth > 0 && <span className="text-muted-foreground">└</span>}
                    <span className="font-mono text-xs text-muted-foreground">{e.code}</span>
                    <span className="font-medium">{e.name}</span>
                    {e.depth === 0 ? (
                      <Badge>Parent</Badge>
                    ) : flat.some((c) => c.parentId === e.id) ? (
                      <Badge variant="secondary">Holding</Badge>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell>{e.country}</TableCell>
                <TableCell>{e.functionalCurrency}</TableCell>
                <TableCell className="text-right tabular-nums">{e.depth === 0 ? "—" : formatPct(e.ownershipPct)}</TableCell>
                <TableCell className="text-right tabular-nums font-medium">{formatPct(e.effectivePct)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {e.depth === 0 ? "—" : formatPct(e.effectivePct.neg().plus(100))}
                </TableCell>
                <TableCell>{e.depth === 0 ? "—" : METHOD_LABELS[e.method]}</TableCell>
                <TableCell>
                  <Badge variant={e.active ? "secondary" : "outline"}>{e.active ? "Active" : "Inactive"}</Badge>
                </TableCell>
                {canManage && (
                  <TableCell>
                    <EntityActions
                      entity={{
                        id: e.id,
                        code: e.code,
                        name: e.name,
                        country: e.country,
                        functionalCurrency: e.functionalCurrency,
                        parentId: e.parentId,
                        ownershipPct: e.ownershipPct,
                        method: e.method,
                        acquisitionEquity: e.acquisitionEquity,
                        active: e.active,
                      }}
                      entities={options}
                    />
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
