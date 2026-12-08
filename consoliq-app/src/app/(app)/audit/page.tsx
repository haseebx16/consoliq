import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePage } from "@/lib/session";
import { formatDateTime } from "@/lib/format";
import { VerifyChainButton } from "./verify-button";

export default async function AuditPage() {
  const current = await requirePage("audit.view");

  const rows = await db
    .select()
    .from(auditLog)
    .where(eq(auditLog.orgId, current.orgId))
    .orderBy(desc(auditLog.id))
    .limit(500);

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Audit log"
        description="Append-only and hash-chained. Records cannot be edited or deleted."
        actions={<VerifyChainButton />}
      />
      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">#</TableHead>
              <TableHead>When</TableHead>
              <TableHead>User</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Details</TableHead>
              <TableHead>Hash</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="tabular-nums text-muted-foreground">{r.id}</TableCell>
                <TableCell className="whitespace-nowrap text-sm">{formatDateTime(r.createdAt)}</TableCell>
                <TableCell>
                  <div className="text-sm">{r.userEmail}</div>
                  <div className="text-xs text-muted-foreground">{r.userRole}</div>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="font-mono">
                    {r.action}
                  </Badge>
                </TableCell>
                <TableCell className="max-w-md">
                  <code className="line-clamp-2 break-all text-xs text-muted-foreground">
                    {r.details ? JSON.stringify(r.details) : ""}
                  </code>
                </TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{r.hash.slice(0, 12)}…</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
