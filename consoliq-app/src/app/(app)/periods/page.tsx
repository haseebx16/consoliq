import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Lock, LockOpen } from "lucide-react";
import { db } from "@/db";
import { periods, user } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { can } from "@/lib/permissions";
import { requirePage } from "@/lib/session";
import { formatDateTime, periodLabel } from "@/lib/format";
import { CreatePeriodDialog, PeriodLockButton } from "./period-controls";

export default async function PeriodsPage() {
  const current = await requirePage();
  const locker = alias(user, "locker");

  const rows = await db
    .select({
      id: periods.id,
      year: periods.year,
      month: periods.month,
      specialPeriod: periods.specialPeriod,
      status: periods.status,
      lockedAt: periods.lockedAt,
      lockedByName: locker.name,
    })
    .from(periods)
    .leftJoin(locker, eq(locker.id, periods.lockedBy))
    .where(eq(periods.orgId, current.orgId))
    .orderBy(desc(periods.year), desc(periods.month), desc(periods.specialPeriod));

  const canLock = can(current.role, "periods.lock");
  const canUnlock = can(current.role, "periods.unlock");

  return (
    <>
      <PageHeader
        eyebrow="Setup"
        title="Reporting periods"
        description="Lock the normal month after close, then open SP1–SP3 for post-close group adjustments (SAP-style)."
        actions={can(current.role, "periods.manage") && <CreatePeriodDialog />}
      />
      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Period</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Locked by</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  No periods yet.
                </TableCell>
              </TableRow>
            )}
            {rows.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-medium">{periodLabel(p)}</TableCell>
                <TableCell>
                  {(p.specialPeriod ?? 0) > 0 ? (
                    <Badge>SP{p.specialPeriod}</Badge>
                  ) : (
                    <Badge variant="outline">Normal</Badge>
                  )}
                </TableCell>
                <TableCell>
                  {p.status === "locked" ? (
                    <Badge variant="destructive">
                      <Lock /> Locked
                    </Badge>
                  ) : (
                    <Badge variant="secondary">
                      <LockOpen /> Open
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {p.lockedAt ? `${p.lockedByName} · ${formatDateTime(p.lockedAt)}` : "—"}
                </TableCell>
                <TableCell>
                  {p.status === "open" && canLock && <PeriodLockButton periodId={p.id} lock />}
                  {p.status === "locked" && canUnlock && <PeriodLockButton periodId={p.id} lock={false} />}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
