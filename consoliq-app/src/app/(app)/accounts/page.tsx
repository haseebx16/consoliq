import { asc, count, eq } from "drizzle-orm";
import { BookOpen } from "lucide-react";
import { db } from "@/db";
import { entityAccounts, groupAccounts } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SYSTEM_TAG_LABELS } from "@/lib/coa-template";
import { can } from "@/lib/permissions";
import { requirePage } from "@/lib/session";
import { AccountDialog, AccountRowEdit, ChartToolbar } from "./account-dialogs";

const TYPE_ORDER = ["asset", "liability", "equity", "revenue", "expense"] as const;
const TYPE_LABELS = { asset: "Assets", liability: "Liabilities", equity: "Equity", revenue: "Revenue", expense: "Expenses" };
const RATE_LABELS = { closing: "Closing", average: "Average", historical: "Historical" };

export default async function AccountsPage() {
  const current = await requirePage("reports.view");
  const canManage = can(current.role, "accounts.manage");

  const [accounts, usage] = await Promise.all([
    db.select().from(groupAccounts).where(eq(groupAccounts.orgId, current.orgId)).orderBy(asc(groupAccounts.code)),
    db
      .select({ id: entityAccounts.groupAccountId, n: count() })
      .from(entityAccounts)
      .groupBy(entityAccounts.groupAccountId),
  ]);
  const usageById = new Map(usage.map((u) => [u.id, u.n]));
  const takenTags = accounts.flatMap((a) => (a.systemTag ? [{ tag: a.systemTag, id: a.id }] : []));

  return (
    <>
      <PageHeader
        eyebrow="Setup"
        title="Group chart of accounts"
        description="Global accounts every local TB account maps into. Create accounts here, or create one while mapping a local account. Rate type controls SAR translation."
        actions={canManage && <ChartToolbar empty={accounts.length === 0} takenTags={takenTags} />}
      />

      {accounts.length === 0 ? (
        <Card className="items-center gap-3 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
            <BookOpen className="size-6" />
          </div>
          <p className="font-medium">No group accounts yet</p>
          <p className="max-w-md text-sm text-muted-foreground">
            {canManage
              ? "Load the IFRS starter chart and adjust it, import your own from Excel, or add accounts one by one."
              : "An administrator or group controller needs to set up the chart of accounts."}
          </p>
          {canManage && <AccountDialog takenTags={takenTags} />}
        </Card>
      ) : (
        <div className="space-y-6">
          {TYPE_ORDER.map((type) => {
            const rows = accounts.filter((a) => a.type === type);
            if (!rows.length) return null;
            return (
              <Card key={type} className="gap-0 p-0">
                <div className="flex items-center justify-between border-b px-4 py-3">
                  <h2 className="font-semibold">{TYPE_LABELS[type]}</h2>
                  <span className="text-xs text-muted-foreground">{rows.length} accounts</span>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-24 ps-4">Code</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>FX rate</TableHead>
                      <TableHead>Flags</TableHead>
                      <TableHead className="text-right">Mapped accounts</TableHead>
                      {canManage && <TableHead className="w-0" />}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="ps-4 font-mono text-xs">{a.code}</TableCell>
                        <TableCell className="font-medium">{a.name}</TableCell>
                        <TableCell className="text-muted-foreground">{a.category ?? "—"}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{RATE_LABELS[a.rateType]}</Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {a.isIntercompany && <Badge variant="secondary">Intercompany</Badge>}
                            {a.systemTag && <Badge>{SYSTEM_TAG_LABELS[a.systemTag]}</Badge>}
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {usageById.get(a.id) ?? 0}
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
                    ))}
                  </TableBody>
                </Table>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
