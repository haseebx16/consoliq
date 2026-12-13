import { and, desc, eq, gte, like, lte } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, memberships, user } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { describeAudit, formatAuditDetails } from "@/lib/audit-labels";
import { formatDateTime } from "@/lib/format";
import { ROLE_LABELS } from "@/lib/permissions";
import type { Role } from "@/db/schema";
import { getT } from "@/i18n/get-locale";
import { requirePage } from "@/lib/session";
import { AuditFilters } from "./audit-filters";
import { VerifyChainButton } from "./verify-button";

function param(v: string | string[] | undefined) {
  return typeof v === "string" ? v : "";
}

function isRole(v: string): v is Role {
  return v in ROLE_LABELS;
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requirePage("audit.view");
  const { t } = await getT();
  const q = await searchParams;
  const userId = param(q.user);
  const area = param(q.area);
  const from = param(q.from);
  const to = param(q.to);

  const filters = [eq(auditLog.orgId, current.orgId)];
  if (userId) filters.push(eq(auditLog.userId, userId));
  if (area) filters.push(like(auditLog.action, `${area}.%`));
  if (from) filters.push(gte(auditLog.createdAt, new Date(`${from}T00:00:00`)));
  if (to) filters.push(lte(auditLog.createdAt, new Date(`${to}T23:59:59.999`)));

  const [rows, people] = await Promise.all([
    db
      .select()
      .from(auditLog)
      .where(and(...filters))
      .orderBy(desc(auditLog.id))
      .limit(500),
    db
      .select({ id: user.id, email: user.email, name: user.name })
      .from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(eq(memberships.orgId, current.orgId))
      .orderBy(user.name),
  ]);

  return (
    <>
      <PageHeader
        eyebrow={t("pages.adminEyebrow")}
        title={t("pages.auditTitle")}
        description={t("pages.auditDesc")}
        actions={<VerifyChainButton />}
      />
      <AuditFilters users={people} values={{ user: userId, area, from, to }} />
      <Card className="gap-0 overflow-hidden p-0">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="ps-4">{t("audit.when")}</TableHead>
              <TableHead>{t("audit.who")}</TableHead>
              <TableHead>{t("audit.what")}</TableHead>
              <TableHead>{t("audit.more")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-12 text-center text-muted-foreground">
                  {t("audit.empty")}
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => {
              const extra = formatAuditDetails(r.action, r.details ?? null);
              const roleLabel = r.userRole && isRole(r.userRole) ? t(`roles.${r.userRole}`) : r.userRole;
              return (
                <TableRow key={r.id}>
                  <TableCell className="ps-4 whitespace-nowrap text-sm">{formatDateTime(r.createdAt)}</TableCell>
                  <TableCell>
                    <div className="text-sm">{r.userEmail ?? "System"}</div>
                    {roleLabel && (
                      <Badge variant="outline" className="mt-0.5 font-normal">
                        {roleLabel}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">{describeAudit(r.action, r.details ?? null)}</TableCell>
                  <TableCell className="max-w-lg text-sm text-muted-foreground">{extra || "—"}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
