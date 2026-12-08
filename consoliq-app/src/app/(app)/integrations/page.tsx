import { desc, eq } from "drizzle-orm";
import { KeyRound } from "lucide-react";
import { db } from "@/db";
import { apiTokens } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { can } from "@/lib/permissions";
import { requirePage } from "@/lib/session";
import { CreateTokenDialog, RevokeTokenButton } from "./token-controls";

export default async function IntegrationsPage() {
  const current = await requirePage("users.manage");
  const tokens = await db
    .select()
    .from(apiTokens)
    .where(eq(apiTokens.orgId, current.orgId))
    .orderBy(desc(apiTokens.createdAt));

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Integrations & API"
        description="Bearer tokens for Power BI / Qlik report pulls and ERP trial-balance intake. One instance per customer."
        actions={can(current.role, "users.manage") && <CreateTokenDialog />}
      />

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Reporting API</CardTitle>
            <CardDescription>Read consolidated figures into any BI tool.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 font-mono text-xs text-muted-foreground">
            <p>GET /api/v1/reports?period=2026-01&amp;view=recon</p>
            <p>views: bs | pl | recon | cf</p>
            <p>Authorization: Bearer cq_…</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Trial balance intake</CardTitle>
            <CardDescription>JSON lines from ERP middleware (Excel upload still available).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 font-mono text-xs text-muted-foreground">
            <p>POST /api/v1/trial-balances</p>
            <p>{`{ entityCode, period, lines: [{ code, debit, credit }] }`}</p>
            <p>Scope: tb.write</p>
          </CardContent>
        </Card>
      </div>

      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="ps-4">Name</TableHead>
              <TableHead>Prefix</TableHead>
              <TableHead>Scopes</TableHead>
              <TableHead>Last used</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {tokens.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                  <div className="flex flex-col items-center gap-2">
                    <KeyRound className="size-8 opacity-40" />
                    No API tokens yet.
                  </div>
                </TableCell>
              </TableRow>
            )}
            {tokens.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="ps-4 font-medium">{t.name}</TableCell>
                <TableCell className="font-mono text-xs">{t.tokenPrefix}…</TableCell>
                <TableCell className="space-x-1">
                  {t.scopes.map((s) => (
                    <Badge key={s} variant="secondary">
                      {s}
                    </Badge>
                  ))}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {t.lastUsedAt ? formatDateTime(t.lastUsedAt) : "Never"}
                </TableCell>
                <TableCell>
                  {t.revokedAt ? <Badge variant="destructive">Revoked</Badge> : <Badge>Active</Badge>}
                </TableCell>
                <TableCell>
                  {!t.revokedAt && <RevokeTokenButton tokenId={t.id} />}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
